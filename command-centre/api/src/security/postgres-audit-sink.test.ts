import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresAuditSink } from "./postgres-audit-sink.js";
import type { AuditEvent } from "./audit.js";

const event: AuditEvent = {
  id: "123e4567-e89b-42d3-a456-426614174001",
  actorSubject: "oidc|staff-1",
  organisationId: "123e4567-e89b-42d3-a456-426614174002",
  action: "POST",
  resourceType: "/api/tasks",
  outcome: "success",
  requestId: "request-123",
  ipAddress: "127.0.0.1",
  userAgent: "test-agent",
  occurredAt: "2026-11-29T13:00:00.000Z",
};

test("PostgreSQL audit sink inserts event with tenant-scoped actor resolution", async () => {
  let statement = "";
  let values: readonly unknown[] = [];
  const sink = createPostgresAuditSink({
    query: async (sql, params = []) => {
      statement = sql;
      values = params;
      return { rows: [] };
    },
  });
  await sink(event);
  assert.match(statement, /INSERT INTO audit_events/);
  assert.match(statement, /organisation_memberships/);
  assert.match(statement, /membership_status = 'active'/);
  assert.equal(values[1], event.organisationId);
  assert.equal(values[2], event.actorSubject);
  assert.equal(values[3], event.action);
  assert.equal(values[6], event.requestId);
});

test("PostgreSQL audit sink supports system events without a tenant or actor", async () => {
  let values: readonly unknown[] = [];
  const sink = createPostgresAuditSink({
    query: async (_sql, params = []) => {
      values = params;
      return { rows: [] };
    },
  });
  await sink({ ...event, actorSubject: null, organisationId: undefined });
  assert.equal(values[1], null);
  assert.equal(values[2], null);
});
