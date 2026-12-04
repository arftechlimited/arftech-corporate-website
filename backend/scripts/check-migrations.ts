import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required for migration checks.");

const pool = new Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  max: 1,
  connectionTimeoutMillis: 5000,
});

async function main() {
  const client = await pool.connect();
  try {
    for (const file of ["001_initial_enquiries.sql", "002_staff_access_audit.sql"]) {
      const sql = await readFile(resolve(process.cwd(), "database", file), "utf8");
      await client.query(sql);
      // Applying each migration twice verifies the documented IF NOT EXISTS safety.
      await client.query(sql);
    }

    const result = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])
       ORDER BY table_name`,
      [["contacts", "organisations", "enquiries", "project_requests", "project_activity", "staff_users", "audit_events"]],
    );
    const actual = result.rows.map((row) => row.table_name);
    const expected = ["audit_events", "contacts", "enquiries", "organisations", "project_activity", "project_requests", "staff_users"];
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(`Migration schema mismatch. Expected ${expected.join(", ")}, received ${actual.join(", ")}`);
    }

    const constraints = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM information_schema.table_constraints
       WHERE constraint_schema = 'public'
         AND constraint_type = 'CHECK'`,
    );
    if (Number(constraints.rows[0]?.count ?? 0) < 8) {
      throw new Error("Expected database CHECK constraints were not created.");
    }
    console.log("Database migrations passed: seven tables, CHECK constraints, and repeat-application verified.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(async (error: unknown) => {
  console.error("Migration verification failed:", error);
  await pool.end();
  process.exitCode = 1;
});
