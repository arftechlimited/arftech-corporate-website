import test from "node:test";
import assert from "node:assert/strict";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import { PostgresIdFinderGrantProposalRepository } from "./postgres-grant-proposal-repository.js";

const org = "123e4567-e89b-42d3-a456-426614174000";
const requester = "123e4567-e89b-42d3-a456-426614174001";
const proposal = "123e4567-e89b-42d3-a456-426614174002";
const approval = "123e4567-e89b-42d3-a456-426614174003";
const grant = {
  staffSubject: "staff-subject-01",
  permission: "idfinder.policy.read" as const,
  customerSubject: null,
  reason: "Read policy configuration for an approved review",
  approvalReference: "ARF-IDF-2027-001",
  effectiveAt: "2027-01-01T00:00:00Z",
  expiresAt: "2027-01-08T00:00:00Z",
};

function fakeDatabase(policyRows = [
  { stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: null },
  { stage_number: 2, approver_roles: ["super_admin"], assigned_to_user_id: null },
]) {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("SELECT u.id")) return { rows: [{ id: requester }] as Row[] };
    if (sql.includes("FROM approval_policy_stages")) return { rows: policyRows as Row[] };
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  return { db, calls };
}

test("proposal and two approval stages are created in one transaction with a bound digest", async () => {
  const { db, calls } = fakeDatabase();
  let id = 0;
  const ids = [proposal, approval, "123e4567-e89b-42d3-a456-426614174004", "123e4567-e89b-42d3-a456-426614174005", "123e4567-e89b-42d3-a456-426614174006", "123e4567-e89b-42d3-a456-426614174007", "123e4567-e89b-42d3-a456-426614174008"];
  const repo = new PostgresIdFinderGrantProposalRepository(
    db,
    () => ids[id++]!,
    () => new Date("2027-01-01T00:00:00Z"),
  );
  const result = await repo.create(
    { organisationId: org, actorSubject: "super-admin-subject", roles: ["super_admin"] },
    { grant, summary: "Approve restricted ID Finder policy access" },
  );
  assert.equal(result.proposalId, proposal);
  assert.equal(result.approvalId, approval);
  assert.match(result.digest, /^[0-9a-f]{64}$/);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO approvals")).length, 1);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO idfinder_grant_proposals")).length, 1);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO approval_stages")).length, 2);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO audit_events")).length, 1);
  assert.equal(calls.find((call) => call.sql.includes("INSERT INTO idfinder_grant_proposals"))?.values[5], result.digest);
});

test("proposal creation fails closed when the exact two-Super-Admin policy is absent", async () => {
  const { db, calls } = fakeDatabase([
    { stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: null },
  ]);
  const repo = new PostgresIdFinderGrantProposalRepository(
    db, () => proposal, () => new Date("2027-01-01T00:00:00Z"),
  );
  await assert.rejects(
    () => repo.create(
      { organisationId: org, actorSubject: "super-admin-subject", roles: ["super_admin"] },
      { grant, summary: "Approve restricted ID Finder policy access" },
    ),
    /idfinder_grant_requires_two_super_admin_stages/,
  );
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO approvals")), false);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO idfinder_grant_proposals")), false);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO audit_events")), false);
});

test("requester cannot be pre-assigned as either approval stage", async () => {
  const { db, calls } = fakeDatabase([
    { stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: requester },
    { stage_number: 2, approver_roles: ["super_admin"], assigned_to_user_id: null },
  ]);
  const repo = new PostgresIdFinderGrantProposalRepository(
    db, () => proposal, () => new Date("2027-01-01T00:00:00Z"),
  );
  await assert.rejects(
    () => repo.create(
      { organisationId: org, actorSubject: "super-admin-subject", roles: ["super_admin"] },
      { grant, summary: "Approve restricted ID Finder policy access" },
    ),
    /idfinder_grant_requester_cannot_be_assigned_approver/,
  );
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO approvals")), false);
});
