import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { runMigrations } from "../dist/database/migration-runner.js";

const { Pool } = pg;
const baseUrl = new URL(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: baseUrl.toString() });
const databaseName = `migration_test_${randomUUID().replaceAll("-", "")}`;
const directory = await mkdtemp(join(tmpdir(), "arftech-pg-migrations-"));
let testPool;
try {
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  baseUrl.pathname = `/${databaseName}`;
  testPool = new Pool({ connectionString: baseUrl.toString(), max: 4 });
  // The cleanup path drops the disposable database with FORCE; PostgreSQL may
  // emit 57P01 for an idle pooled client during teardown. Handle pool-level
  // idle-client errors so teardown does not crash the Node process.
  testPool.on("error", (error) => {
    if (error.code !== "57P01") {
      process.stderr.write(`Unexpected idle PostgreSQL pool error: ${error.message}\\n`);
    }
  });

  await writeFile(join(directory, "0001_create_probe.sql"),
    "CREATE TABLE runner_probe (id integer PRIMARY KEY);");
  await writeFile(join(directory, "0002_fail_on_purpose.sql"),
    "CREATE TABLE runner_should_rollback (id integer); SELECT * FROM table_that_does_not_exist;");
  await assert.rejects(runMigrations(testPool, { directory }));
  const probe = await testPool.query("SELECT to_regclass('public.runner_probe') AS probe");
  assert.equal(probe.rows[0].probe, "runner_probe", "earlier committed migration remains");
  const rolledBack = await testPool.query("SELECT to_regclass('public.runner_should_rollback') AS probe");
  assert.equal(rolledBack.rows[0].probe, null, "failed migration DDL is rolled back");
  const history = await testPool.query("SELECT name FROM schema_migrations ORDER BY name");
  assert.deepEqual(history.rows.map(row => row.name), ["0001_create_probe.sql"]);

  await writeFile(join(directory, "0002_fail_on_purpose.sql"),
    "CREATE TABLE runner_should_rollback (id integer);");
  const concurrent = await Promise.all([
    runMigrations(testPool, { directory }),
    runMigrations(testPool, { directory }),
  ]);
  assert.equal(concurrent.reduce((n, result) => n + result.applied.length, 0), 1,
    "advisory lock ensures concurrent runners apply a migration once");
  const repeat = await runMigrations(testPool, { directory });
  assert.deepEqual(repeat.applied, [], "repeat execution is a no-op");

  await writeFile(join(directory, "0001_create_probe.sql"),
    "CREATE TABLE runner_probe (id bigint PRIMARY KEY);");
  await assert.rejects(runMigrations(testPool, { directory }), /checksum mismatch/,
    "edited applied migration is rejected");
  process.stdout.write("PostgreSQL migration integration checks passed: rollback, checksum drift, repeat-run and concurrency.\\n");
} finally {
  if (testPool) await testPool.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
  await rm(directory, { recursive: true, force: true });
}
