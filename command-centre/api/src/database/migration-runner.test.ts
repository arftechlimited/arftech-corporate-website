import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";
import { runMigrations } from "./migration-runner.js";

function fakePool(existing: Array<{ name: string; checksum: string }> = [], failOnHistoryInsert = false) {
  const calls: string[] = [];
  let history = [...existing];
  let schemaCreated = false;
  let transactionSnapshot: { history: typeof history; schemaCreated: boolean } | undefined;
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      const normalized = sql.trim();
      calls.push(normalized.split(/\\s+/).slice(0, 4).join(" "));
      if (normalized === "BEGIN") {
        transactionSnapshot = { history: [...history], schemaCreated };
      } else if (normalized === "COMMIT") {
        transactionSnapshot = undefined;
      } else if (normalized === "ROLLBACK") {
        if (transactionSnapshot) {
          history = transactionSnapshot.history;
          schemaCreated = transactionSnapshot.schemaCreated;
        }
        transactionSnapshot = undefined;
      } else if (normalized.includes("SELECT name, checksum FROM schema_migrations")) {
        return { rows: history };
      } else if (normalized.startsWith("CREATE TABLE example")) {
        schemaCreated = true;
      } else if (normalized.includes("INSERT INTO schema_migrations")) {
        if (failOnHistoryInsert) throw new Error("simulated checksum insert failure");
        history.push({ name: String(values[0]), checksum: String(values[1]) });
      }
      return { rows: [] };
    },
    release: () => { calls.push("RELEASE"); },
  } as unknown as PoolClient;
  const pool = { connect: async () => client } as unknown as Pick<Pool, "connect">;
  return { pool, calls, get history() { return history; }, get schemaCreated() { return schemaCreated; } };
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

test("migration DDL rolls back when checksum history insert fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "arftech-migrations-"));
  try {
    await writeFile(join(directory, "0001_foundation.sql"), "CREATE TABLE example (id text);");
    const fake = fakePool([], true);
    await assert.rejects(
      runMigrations(fake.pool, { directory }),
      /simulated checksum insert failure/,
    );
    assert.equal(fake.schemaCreated, false, "DDL must roll back with the failed history insert");
    assert.equal(fake.history.length, 0, "no migration history row may survive");
    assert.ok(fake.calls.includes("ROLLBACK"));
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
