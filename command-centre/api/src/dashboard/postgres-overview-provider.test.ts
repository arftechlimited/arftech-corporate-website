import test from "node:test";
import assert from "node:assert/strict";
import { PostgresExecutiveOverviewProvider, type SqlClient } from "./postgres-overview-provider.js";

const fixedNow = new Date("2026-11-29T12:00:00.000Z");

test("requires active organisation membership before reading metrics", async () => {
  const calls: string[] = [];
  const db: SqlClient = {
    async query<Row>(sql: string) {
      calls.push(sql);
      return { rows: [{ active: false }] as unknown as Row[] };
    },
  };
  const provider = new PostgresExecutiveOverviewProvider(db, () => fixedNow);
  await assert.rejects(
    provider.getOverview("00000000-0000-4000-8000-000000000001", "oidc-subject"),
    /active_organisation_membership_required/,
  );
  assert.equal(calls.length, 1);
});

test("calculates overview using organisation-scoped parameterized queries", async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const db: SqlClient = {
    async query<Row>(sql: string, values: readonly unknown[] = []) {
      calls.push({ sql, values });
      if (sql.includes("organisation_memberships")) {
        return { rows: [{ active: true }] as unknown as Row[] };
      }
      if (sql.includes("projects_at_risk")) {
        return { rows: [{
          active_projects: 3, projects_at_risk: 1, open_tasks: 8,
          overdue_tasks: 2, open_enquiries: 4, pending_approvals: 1,
        }] as unknown as Row[] };
      }
      return { rows: [{
        division_id: "software-engineering-digital-platforms",
        active_projects: 2, open_tasks: 5, overdue_tasks: 1,
      }] as unknown as Row[] };
    },
  };
  const provider = new PostgresExecutiveOverviewProvider(db, () => fixedNow);
  const result = await provider.getOverview(
    "00000000-0000-4000-8000-000000000001",
    "oidc-subject",
  );
  assert.equal(result.organisation.activeProjects, 3);
  assert.equal(result.organisation.overdueTasks, 2);
  assert.equal(result.divisions[0]?.divisionId, "software-engineering-digital-platforms");
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.match(call.sql, /\$1/);
    assert.equal(call.values[0], "00000000-0000-4000-8000-000000000001");
  }
});
