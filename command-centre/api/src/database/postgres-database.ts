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

export function createDatabaseFromEnvironment(env: NodeJS.ProcessEnv = process.env): PostgresDatabase | undefined {
  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) return undefined;
  return new PostgresDatabase({
    connectionString,
    maxConnections: Number(env.PGPOOL_MAX ?? 5),
    connectionTimeoutMs: Number(env.PGCONNECT_TIMEOUT_MS ?? 5_000),
    idleTimeoutMs: Number(env.PGIDLE_TIMEOUT_MS ?? 30_000),
    ssl: env.PGSSL === "true",
  });
}
