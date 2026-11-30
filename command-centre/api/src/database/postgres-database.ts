import { Pool, type PoolClient, type QueryResultRow } from "pg";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { SqlResult } from "../dashboard/postgres-overview-provider.js";

export interface DatabaseConfig {
  connectionString: string;
  maxConnections?: number;
  connectionTimeoutMs?: number;
  idleTimeoutMs?: number;
  ssl?: boolean;
}

/** A real PostgreSQL pool with explicit transaction boundaries for repositories. */
export class PostgresDatabase implements ApprovalDatabase {
  private readonly pool: Pool;

  constructor(config: DatabaseConfig) {
    this.pool = new Pool({
      connectionString: config.connectionString,
      max: config.maxConnections ?? 5,
      connectionTimeoutMillis: config.connectionTimeoutMs ?? 5_000,
      idleTimeoutMillis: config.idleTimeoutMs ?? 30_000,
      allowExitOnIdle: false,
      ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    });
    this.pool.on("error", (error) => {
      // Do not log connection strings or query parameters.
      process.stderr.write(`[database] idle client error: ${error.message.slice(0, 300)}\\n`);
    });
  }

  async query<Row = Record<string, unknown>>(
    sql: string,
    values: readonly unknown[] = [],
  ): Promise<SqlResult<Row>> {
    const result = await this.pool.query(sql, [...values]);
    return { rows: result.rows as Row[] };
  }

  async transaction<T>(work: (tx: ApprovalTransaction) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tx: ApprovalTransaction = {
        query: async <Row = Record<string, unknown>>(sql: string, values: readonly unknown[] = []) => {
          const result = await client.query(sql, [...values]);
          return { rows: result.rows as Row[] };
        },
      };
      const value = await work(tx);
      await client.query("COMMIT");
      return value;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      client.release();
    }
  }

  async checkReady(): Promise<boolean> {
    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/** Enforces encrypted PostgreSQL connections with CA and hostname verification. */
export function normalizeVerifiedTlsConnectionString(connectionString: string): string {
  const parsed = new URL(connectionString);
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("database_url_must_use_postgres_protocol");
  }
  parsed.searchParams.set("sslmode", "verify-full");
  return parsed.toString();
}

export function createDatabaseFromEnvironment(env: NodeJS.ProcessEnv = process.env): PostgresDatabase | undefined {
  const rawConnectionString = env.DATABASE_URL?.trim();
  if (!rawConnectionString) return undefined;
  let connectionString: string;
  try { connectionString = normalizeVerifiedTlsConnectionString(rawConnectionString); }
  catch (error) {
    if (error instanceof Error && error.message === "database_url_must_use_postgres_protocol") throw error;
    throw new Error("invalid_database_url");
  }
  const positiveInteger = (name: string, fallback: number, maximum: number): number => {
    const raw = env[name];
    if (raw === undefined || raw.trim() === "") return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
      throw new Error(`invalid_${name.toLowerCase()}`);
    }
    return value;
  };
  const sslValue = env.PGSSL ?? "false";
  if (sslValue !== "true" && sslValue !== "false") throw new Error("invalid_pgssl");
  return new PostgresDatabase({
    connectionString,
    maxConnections: positiveInteger("PGPOOL_MAX", 5, 50),
    connectionTimeoutMs: positiveInteger("PGCONNECT_TIMEOUT_MS", 5_000, 120_000),
    idleTimeoutMs: positiveInteger("PGIDLE_TIMEOUT_MS", 30_000, 600_000),
    ssl: sslValue === "true",
  });
}
