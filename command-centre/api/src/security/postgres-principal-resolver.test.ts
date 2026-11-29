import assert from "node:assert/strict";
import test from "node:test";
import { PostgresPrincipalResolver } from "./postgres-principal-resolver.js";
import type { SessionSqlClient } from "./postgres-session-store.js";

function database(rows: unknown[]) {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const db: SessionSqlClient = {
    async query<Row>(sql: string, values: readonly unknown[] = []) {
      calls.push({ sql, values });
      return { rows: rows as Row[] };
    },
  };
  return { db, calls };
}

const session = {
  identityProvider: "https://identity.example",
  identitySubject: "subject-123",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
};

test("loads roles and scopes from trusted platform tables", async () => {
  const { db, calls } = database([{
    subject: "subject-123", organisation_id: "org-uuid",
    roles: ["division_lead", "staff"],
    division_ids: ["software-engineering-digital-platforms"],
    project_ids: ["project-uuid"],
  }]);
  const principal = await new PostgresPrincipalResolver(db).resolve(session);
  assert.deepEqual(principal, {
    subject: "subject-123", organisationId: "org-uuid",
    roles: ["division_lead", "staff"],
    divisionIds: ["software-engineering-digital-platforms"],
    projectIds: ["project-uuid"],
  });
  assert.match(calls[0]!.sql, /organisation_memberships/);
  assert.match(calls[0]!.sql, /user_roles/);
  assert.match(calls[0]!.sql, /project_members/);
  assert.deepEqual(calls[0]!.values, ["https://identity.example", "subject-123"]);
});

test("denies identities without one unambiguous active organisation", async () => {
  const { db } = database([]);
  assert.equal(await new PostgresPrincipalResolver(db).resolve(session), null);
});

test("rejects unexpected persisted roles instead of silently dropping them", async () => {
  const { db } = database([{
    subject: "subject-123", organisation_id: "org-uuid",
    roles: ["root_admin"], division_ids: [], project_ids: [],
  }]);
  await assert.rejects(
    new PostgresPrincipalResolver(db).resolve(session),
    /invalid_persisted_platform_role/,
  );
});

test("rejects a row whose subject does not match the session", async () => {
  const { db } = database([{
    subject: "other-subject", organisation_id: "org-uuid",
    roles: [], division_ids: [], project_ids: [],
  }]);
  assert.equal(await new PostgresPrincipalResolver(db).resolve(session), null);
});
