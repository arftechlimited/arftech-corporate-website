import { PostgresDatabase } from "../database/postgres-database.js";
import { expireStockReservations } from "./stock-reservation-expiry.js";

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required; no stock reservations were expired");
  const db = new PostgresDatabase({
    connectionString,
    maxConnections: 1,
    ssl: process.env.PGSSL === "true",
  });
  try {
    const result = await expireStockReservations(db);
    process.stdout.write(`Stock reservation expiry run complete. Reservations expired: ${result.expired}. Units restored: ${result.restoredUnits}.\n`);
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown expiry job failure";
  process.stderr.write(`Stock reservation expiry job failed: ${message}\n`);
  process.exitCode = 1;
});
