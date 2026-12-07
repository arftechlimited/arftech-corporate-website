import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool, PoolClient, QueryResult } from "pg";
import { isLegacyMigrationApplied, LEGACY_MIGRATION_ALIASES, runMigrations } from "./migration-runner.js";

function fakePool(existing: Array<{ name: string; checksum: string }> = []) {
  const calls: string[] = [];
  let history = [...existing];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      calls.push(sql.trim().split(/\s+/).slice(0, 4).join(" "));
      if (sql.includes("SELECT name, checksum FROM schema_migrations")) return { rows: history };
      if (sql.includes("INSERT INTO schema_migrations")) {
        history.push({ name: String(values[0]), checksum: String(values[1]) });
      }
      return { rows: [] };
    },
    release: () => { calls.push("RELEASE"); },
  } as unknown as PoolClient;
  const pool = { connect: async () => client } as unknown as Pick<Pool, "connect">;
  return { pool, calls, history };
}

test("migration runner applies files once and records checksums", async () => {
  const directory = await mkdtemp(join(tmpdir(), "arftech-migrations-"));
  try {
    await writeFile(join(directory, "0001_foundation.sql"), "CREATE TABLE example (id text);");
    const fake = fakePool();
    const first = await runMigrations(fake.pool, { directory });
    assert.deepEqual(first.applied, ["0001_foundation.sql"]);
    assert.deepEqual(first.alreadyApplied, []);
    assert.equal(fake.history.length, 1);
    assert.ok(fake.calls.includes("BEGIN"));
    assert.ok(fake.calls.includes("COMMIT"));
    assert.ok(fake.calls.includes("RELEASE"));

    const second = await runMigrations(fake.pool, { directory });
    assert.deepEqual(second.applied, []);
    assert.deepEqual(second.alreadyApplied, ["0001_foundation.sql"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("migration runner refuses checksum drift", async () => {
  const directory = await mkdtemp(join(tmpdir(), "arftech-migrations-"));
  try {
    const name = "0001_foundation.sql";
    await writeFile(join(directory, name), "SELECT 1;");
    const fake = fakePool([{ name, checksum: "0".repeat(64) }]);
    await assert.rejects(
      runMigrations(fake.pool, { directory }),
      /checksum mismatch/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("production migrations require backup confirmation and explicit opt-in", async () => {
  const fake = fakePool();
  await assert.rejects(
    runMigrations(fake.pool, { directory: tmpdir(), environment: "production" }),
    /Production migrations blocked/,
  );
  assert.equal(fake.calls.length, 0);
});

test("migration runner refuses an empty migration directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "arftech-migrations-"));
  try {
    const fake = fakePool();
    await assert.rejects(runMigrations(fake.pool, { directory }), /No migration files found/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("all pinned legacy migration aliases require exact production checksum matches", () => {
  const legacyName = "0047_catalogue_stock_reservations.sql";
  const currentName = "0048_catalogue_stock_reservations.sql";
  const checksum = "0944ab999e85697be717424b63e779481c30b9515f2ef41053fd9f4db6cf4d6a";
  const known = new Map([[legacyName, checksum]]);
  assert.equal(isLegacyMigrationApplied(currentName, checksum, known), true);
  const communications = LEGACY_MIGRATION_ALIASES["0044_crm_support_communications.sql"];
  assert.ok(communications);
  assert.equal(isLegacyMigrationApplied("0044_crm_support_communications.sql", communications.checksum, new Map([[communications.legacyName, communications.checksum]])), true);
  assert.throws(
    () => isLegacyMigrationApplied(currentName, "f".repeat(64), known),
    /Legacy migration alias checksum mismatch/,
  );
  assert.equal(isLegacyMigrationApplied(currentName, checksum, new Map()), false);
});
