import test from "node:test";
import assert from "node:assert/strict";
import { PostgresAuditAdministrationRepository } from "./audit-administration.js";

const organisationId = "123e4567-e89b-42d3-a456-426614174002";

test("audit register is tenant-scoped, searchable, filtered and paginated", async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const repository = new PostgresAuditAdministrationRepository({
    async query<Row>(sql: string, values: readonly unknown[] = []): Promise<{ rows: Row[] }> {
      calls.push({ sql, values: [...values] });
      if (sql.includes("count(*)")) return { rows: [{ total: "31" } as Row] };
      return { rows: [{ id: "event-1", action: "platform_user.suspended", outcome: "success" } as Row] };
    },
  });
  const result = await repository.list(organisationId, {
    q: "operator", outcome: "denied", from: "2026-11-01", to: "2026-11-29", page: 2, limit: 10,
  });
  assert.equal(calls.length, 2);
  assert.match(calls[0]!.sql, /ae\.organisation_id = \$1::uuid/);
  assert.match(calls[0]!.sql, /ae\.action ILIKE/);
  assert.match(calls[0]!.sql, /ae\.outcome = \$7/);
  assert.match(calls[0]!.sql, /ae\.occurred_at >= \$8::date/);
  assert.match(calls[0]!.sql, /ae\.occurred_at < \(\$9::date/);
  assert.deepEqual(calls[0]!.values, [organisationId, "operator", "operator", "operator", "operator", "operator", "denied", "2026-11-01", "2026-11-29"]);
  assert.match(calls[1]!.sql, /ORDER BY ae\.occurred_at DESC/);
  assert.match(calls[1]!.sql, /LIMIT \$10 OFFSET \$11/);
  assert.deepEqual(calls[1]!.values.slice(-2), [10, 10]);
  assert.equal(result.pagination.total, 31);
  assert.equal(result.pagination.pages, 4);
  assert.equal(result.events.length, 1);
});

test("audit register never accepts caller-provided SQL fragments", async () => {
  let values: readonly unknown[] = [];
  const repository = new PostgresAuditAdministrationRepository({
    async query<Row>(_sql: string, params: readonly unknown[] = []): Promise<{ rows: Row[] }> { values = params; return { rows: [{ total: "0" } as Row] }; },
  });
  await repository.list(organisationId, { q: "' OR 1=1 --", page: 1, limit: 25 });
  assert.ok(values.slice(1, 6).every(value => value === "' OR 1=1 --"));
});

test("audit summary aggregates organisation-scoped outcomes and actor activity", async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const repository = new PostgresAuditAdministrationRepository({
    async query<Row>(sql: string, values: readonly unknown[] = []): Promise<{ rows: Row[] }> {
      calls.push({ sql, values: [...values] });
      if (sql.includes("count(DISTINCT")) return { rows: [{ total_events: "42", success_events: "36", denied_events: "4", failure_events: "2", distinct_actors: "3" } as Row] };
      return { rows: [{ actor_id: "user-1", actor_name: "Operator", total_events: "20", denied_events: "2" } as Row] };
    },
  });
  const result = await repository.summary(organisationId, { from: "2026-11-01", to: "2026-11-30" });
  assert.equal(calls.length, 2);
  assert.match(calls[0]!.sql, /ae\.organisation_id = \$1::uuid/);
  assert.match(calls[0]!.sql, /ae\.occurred_at >= \$2::date/);
  assert.match(calls[0]!.sql, /ae\.occurred_at < \(\$3::date/);
  assert.match(calls[1]!.sql, /GROUP BY pu\.id/);
  assert.match(calls[1]!.sql, /LIMIT 100/);
  assert.deepEqual(calls[0]!.values, [organisationId, "2026-11-01", "2026-11-30"]);
  assert.deepEqual(calls[1]!.values, calls[0]!.values);
  assert.equal(result.totals.totalEvents, 42);
  assert.equal(result.totals.distinctActors, 3);
  assert.equal(result.actors.length, 1);
});


test("customer policy audit history excludes unrelated organisational events", async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const repository = new PostgresAuditAdministrationRepository({
    async query<Row>(sql: string, values: readonly unknown[] = []): Promise<{ rows: Row[] }> {
      calls.push({ sql, values: [...values] });
      if (sql.includes("count(*)")) return { rows: [{ total: "2" } as Row] };
      return { rows: [{ id: "policy-event", action: "CUSTOMER_POLICY_PUBLISH" } as Row] };
    },
  });
  const result = await repository.listCustomerPolicyEvents(organisationId, {
    page: 1, limit: 25,
  });
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.match(call.sql, /ae\.organisation_id = \$1::uuid/);
    assert.match(call.sql, /ae\.action LIKE 'CUSTOMER_POLICY_%'/);
    assert.match(call.sql, /ae\.action = 'READ_CUSTOMER_POLICIES'/);
    assert.match(call.sql, /ae\.resource_type IN \('customer_policy','customer_policies'\)/);
  }
  assert.deepEqual(calls[0]!.values, [organisationId]);
  assert.equal(result.pagination.total, 2);
  assert.equal(result.events.length, 1);
});
