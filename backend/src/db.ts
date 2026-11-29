import { Pool } from "pg";
const databaseUrl = process.env.DATABASE_URL;
export const pool = databaseUrl ? new Pool({
  connectionString: databaseUrl,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000,
}) : null;
