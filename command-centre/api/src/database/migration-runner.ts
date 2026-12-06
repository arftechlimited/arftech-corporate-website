import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";

const LOCK_NAMESPACE = 781_204;
const LOCK_KEY = 19_860_114;

export interface MigrationRunOptions {
  directory: string;
  environment?: string;
  backupConfirmed?: boolean;
  allowProduction?: boolean;
}

export interface MigrationRunResult {
  applied: string[];
  alreadyApplied: string[];
}

interface AppliedMigration {
  name: string;
  checksum: string;
}

function stripTransactionEnvelope(sql: string): string {
  const lines = sql.split(/\r?\n/);
  const isCommentOrBlank = (line: string) => {
    const value = line.trim();
    return value === "" || value.startsWith("--");
  };

  const firstStatement = lines.findIndex((line) => !isCommentOrBlank(line));
  const firstLine = firstStatement >= 0 ? lines[firstStatement] : undefined;
  if (firstStatement >= 0 && firstLine && /^BEGIN\s*;$/i.test(firstLine.trim())) {
    lines.splice(firstStatement, 1);
  }

  let lastStatement = lines.length - 1;
  while (lastStatement >= 0 && isCommentOrBlank(lines[lastStatement] ?? "")) lastStatement--;
  const lastLine = lastStatement >= 0 ? lines[lastStatement] : undefined;
  if (lastStatement >= 0 && lastLine && /^COMMIT\s*;$/i.test(lastLine.trim())) {
    lines.splice(lastStatement, 1);
  }

  return lines.join("\n").trim();
}

export async function runMigrations(pool: Pick<Pool, "connect">, options: MigrationRunOptions): Promise<MigrationRunResult> {
  if (options.environment === "production" &&
      (!options.backupConfirmed || !options.allowProduction)) {
    throw new Error("Production migrations blocked: confirm a current backup and explicitly allow production migrations");
  }

  const client = await pool.connect();
  const applied: string[] = [];
  const alreadyApplied: string[] = [];
  let locked = false;

  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [LOCK_NAMESPACE, LOCK_KEY]);
    locked = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum char(64) NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const names = (await readdir(options.directory))
      .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name))
      .sort();

    if (names.length === 0) throw new Error("No migration files found");

    const existing = await client.query<AppliedMigration>(
      "SELECT name, checksum FROM schema_migrations ORDER BY name",
    );
    const known = new Map(existing.rows.map((row) => [row.name, row.checksum.trim()]));

    for (const name of names) {
      const sql = await readFile(join(options.directory, name), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = known.get(name);

      if (previous) {
        if (previous !== checksum) throw new Error(`Migration checksum mismatch: ${name}`);
        alreadyApplied.push(name);
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(stripTransactionEnvelope(sql));
        await client.query(
          "INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)",
          [name, checksum],
        );
        await client.query("COMMIT");
        applied.push(name);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    return { applied, alreadyApplied };
  } finally {
    if (locked) {
      try { await client.query("SELECT pg_advisory_unlock($1, $2)", [LOCK_NAMESPACE, LOCK_KEY]); }
      catch { /* connection release drops session lock */ }
    }
    client.release();
  }
}
