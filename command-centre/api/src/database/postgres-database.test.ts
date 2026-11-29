import test from "node:test";
import assert from "node:assert/strict";
import { createDatabaseFromEnvironment } from "./postgres-database.js";

test("leaves database disabled when DATABASE_URL is blank", () => {
  assert.equal(createDatabaseFromEnvironment({ DATABASE_URL: "  " } as NodeJS.ProcessEnv), undefined);
});

test("rejects malformed database connection settings instead of coercing values", () => {
  assert.throws(() => createDatabaseFromEnvironment({ DATABASE_URL: "https://not-postgres.example/db" } as NodeJS.ProcessEnv), /database_url_must_use_postgres_protocol/);
  assert.throws(() => createDatabaseFromEnvironment({ DATABASE_URL: "postgres://user:pass@localhost/db", PGPOOL_MAX: "not-a-number" } as NodeJS.ProcessEnv), /invalid_pgpool_max/);
  assert.throws(() => createDatabaseFromEnvironment({ DATABASE_URL: "postgres://user:pass@localhost/db", PGCONNECT_TIMEOUT_MS: "0" } as NodeJS.ProcessEnv), /invalid_pgconnect_timeout_ms/);
  assert.throws(() => createDatabaseFromEnvironment({ DATABASE_URL: "postgres://user:pass@localhost/db", PGSSL: "sometimes" } as NodeJS.ProcessEnv), /invalid_pgssl/);
});
