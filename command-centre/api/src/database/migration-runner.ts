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


// These aliases preserve historical production filenames without rewriting
// schema_migrations. Each pinned checksum must match BOTH the recorded legacy
// row and the current migration file before the runner skips that file.
export const LEGACY_MIGRATION_ALIASES: Record<string, { legacyName: string; checksum: string }> = {
  "0044_crm_support_communications.sql": {
    legacyName: "0043_crm_support_communications.sql",
    checksum: "618b76c939812d4cc0debe0a596dc2bd92bd96df24ecb6a5bf29114cf1f6045f",
  },
  "0045_crm_support_feedback.sql": {
    legacyName: "0044_crm_support_feedback.sql",
    checksum: "da860f942bf39bd6e94ec4accc0479894f0e050682ce0b7df0e0413b731cd9b4",
  },
  "0046_product_stock_quantity.sql": {
    legacyName: "0045_product_stock_quantity.sql",
    checksum: "1778596160c419859d3eaa4b072998204ddd34ff59b2a1d353a735dbe52bb5b4",
  },
  "0047_digital_service_pricing.sql": {
    legacyName: "0046_digital_service_pricing.sql",
    checksum: "9efa499af49d2937c886250feed808bee2d47cbff904138eb98b1aab384ea1c2",
  },
  "0048_catalogue_stock_reservations.sql": {
    legacyName: "0047_catalogue_stock_reservations.sql",
    checksum: "0944ab999e85697be717424b63e779481c30b9515f2ef41053fd9f4db6cf4d6a",
  },
};

export function isLegacyMigrationApplied(
  name: string,
  checksum: string,
  known: ReadonlyMap<string, string>,
): boolean {
  const alias = LEGACY_MIGRATION_ALIASES[name];
  if (!alias) return false;
  const recordedLegacyChecksum = known.get(alias.legacyName);
  if (!recordedLegacyChecksum) return false;
  if (recordedLegacyChecksum !== alias.checksum || checksum !== alias.checksum) {
    throw new Error(`Legacy migration alias checksum mismatch: ${name} (recorded as ${alias.legacyName})`);
  }
  return true;
}

interface AppliedMigration {
  name: string;
  checksum: string;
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

      if (!previous && isLegacyMigrationApplied(name, checksum, known)) {
        alreadyApplied.push(name);
        continue;
      }

      if (previous) {
        if (previous !== checksum) throw new Error(`Migration checksum mismatch: ${name}`);
        alreadyApplied.push(name);
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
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
