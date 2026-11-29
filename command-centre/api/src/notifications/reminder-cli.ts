import { PostgresDatabase } from "../database/postgres-database.js";
import { generateCrmFollowUpReminders } from "./reminder-service.js";

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required; no reminders were generated");
  const db = new PostgresDatabase({ connectionString, maxConnections: 1, ssl: process.env.PGSSL === "true" });
  try {
    const result = await generateCrmFollowUpReminders(db);
    process.stdout.write(`CRM follow-up reminder run complete. Created: ${result.created}.\\n`);
  } finally {
    await db.close();
  }
}
main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown reminder job failure";
  process.stderr.write(`CRM follow-up reminder job failed: ${message}\\n`);
  process.exitCode = 1;
});
