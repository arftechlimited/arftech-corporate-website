import { resolve } from "node:path";
import { Pool } from "pg";
import { runMigrations } from "./migration-runner.js";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required; no database changes were made");
  if (process.env.MIGRATIONS_ALLOW_APPLY !== "true") {
    throw new Error("Migration execution blocked: set MIGRATIONS_ALLOW_APPLY=true after reviewing the target and migration plan");
  }

  const environment = process.env.NODE_ENV ?? "development";
  const production = environment === "production";
  const backupConfirmed = process.env.MIGRATIONS_BACKUP_CONFIRMED === "true";
  const allowProduction = process.env.MIGRATIONS_ALLOW_PRODUCTION === "true";
  if (production && (!backupConfirmed || !allowProduction)) {
    throw new Error("Production migration blocked: confirm a current restorable backup and set MIGRATIONS_ALLOW_PRODUCTION=true");
  }

  const directory = resolve(process.cwd(), "migrations");
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: Number(process.env.PGCONNECT_TIMEOUT_MS ?? 5000),
    idleTimeoutMillis: 5000,
    ...(process.env.PGSSL === "true" ? { ssl: { rejectUnauthorized: true } } : {}),
  });

  try {
    const result = await runMigrations(pool, {
      directory,
      environment,
      backupConfirmed,
      allowProduction,
    });
    process.stdout.write(`Migration run complete. Applied: ${result.applied.length}; already applied: ${result.alreadyApplied.length}.\n`);
    for (const name of result.applied) process.stdout.write(`APPLIED ${name}\n`);
    for (const name of result.alreadyApplied) process.stdout.write(`UNCHANGED ${name}\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown migration failure";
  process.stderr.write(`Migration run failed: ${message}\n`);
  process.exitCode = 1;
});
