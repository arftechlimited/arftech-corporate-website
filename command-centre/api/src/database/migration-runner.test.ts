import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool, PoolClient, QueryResult } from "pg";
import { isLegacyMigrationApplied, LEGACY_MIGRATION_ALIASES, runMigrations } from "./migration-runner.js";

function fakePool(existing: Array<{ name: string; checksum: string }> = [], historicalApprovalEscalationSchemaPresent = false) {
  const calls: string[] = [];
  let history = [...existing];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      calls.push(sql.trim().split(/\s+/).slice(0, 4).join(" "));
      if (sql.includes("SELECT name, checksum FROM schema_migrations")) return { rows: history };
      if (sql.includes("matching_constraints")) return { rows: [{ matching_constraints: historicalApprovalEscalationSchemaPresent ? 3 : 2, matching_comment: historicalApprovalEscalationSchemaPresent }] };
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

test("migration runner accepts historical 0021 checksum only when the complete schema is verified", async () => {
  const directory = await mkdtemp(join(tmpdir(), "arftech-migrations-"));
  try {
    const name = "0021_approval_escalation_notifications.sql";
    await writeFile(join(directory, name), "SELECT 1; -- current migration representation");
    const historicalChecksum = "ecee5ffe678524f63484baf82e98b4cf8cb28cb9cb853bc4b3cfcf4d3b41fb8d";

    const verified = fakePool([{ name, checksum: historicalChecksum }], true);
    const result = await runMigrations(verified.pool, { directory });
    assert.deepEqual(result.applied, []);
    assert.deepEqual(result.alreadyApplied, [name]);

    const incomplete = fakePool([{ name, checksum: historicalChecksum }], false);
    await assert.rejects(
      runMigrations(incomplete.pool, { directory }),
      /Migration checksum mismatch: 0021_approval_escalation_notifications.sql/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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
  for (const [currentName, alias] of Object.entries(LEGACY_MIGRATION_ALIASES)) {
    const known = new Map([[alias.legacyName, alias.checksum]]);
    assert.equal(isLegacyMigrationApplied(currentName, alias.checksum, known), true);
    assert.throws(
      () => isLegacyMigrationApplied(currentName, "f".repeat(64), known),
      /Legacy migration alias checksum mismatch/,
    );
    assert.equal(isLegacyMigrationApplied(currentName, alias.checksum, new Map()), false);
  }
});
