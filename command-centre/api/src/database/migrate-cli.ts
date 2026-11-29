import { resolve } from "node:path";
import { Pool } from "pg";
import { runMigrations } from "./migration-runner.js";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const environment = process.env.MIGRATIONS_ENV ?? "development";
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5_000,
    ...(process.env.PGSSL === "true" ? { ssl: { rejectUnauthorized: true } } : {}),
  });

  try {
    const result = await runMigrations(pool, {
      directory: resolve(process.cwd(), "migrations"),
      environment,
      backupConfirmed: process.env.MIGRATIONS_BACKUP_CONFIRMED === "true",
      allowProduction: process.env.ALLOW_PRODUCTION_MIGRATIONS === "true",
    });
    process.stdout.write(JSON.stringify(result, null, 2) + "\\n");
  } catch (error) {
    process.stderr.write(`Migration failed: ${error instanceof Error ? error.message : "unknown error"}\\n`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
