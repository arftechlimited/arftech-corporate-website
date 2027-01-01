import test from "node:test";
import assert from "node:assert/strict";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import { PostgresIdFinderGrantProposalRepository } from "./postgres-grant-proposal-repository.js";
import { createIdFinderGrantProposalSha256 } from "./grant-proposal-digest.js";
import { createIdFinderPersistedGrantSha256 } from "./grant-approval-capability.js";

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
    if (sql.includes("SELECT u.id") && sql.includes("ANY($2::uuid[])")) return { rows: [] as Row[] };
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


function decisionDatabase(options: { tamperDigest?: boolean; raceStageUpdate?: boolean; expiredProposal?: boolean } = {}) {
  const actorOne = "123e4567-e89b-42d3-a456-426614174010";
  const actorTwo = "123e4567-e89b-42d3-a456-426614174011";
  const digest = createIdFinderGrantProposalSha256({ proposalId: proposal, organisationId: org, grant });
  const state: {
    approvalStatus: string;
    proposalStatus: string;
    digest: string;
    stages: Array<{ id: string; stage_number: number; approver_roles: string[]; assigned_to_user_id: string | null; decided_by_user_id: string | null; decision: string | null }>;
  } = {
    approvalStatus: "pending",
    proposalStatus: "pending",
    digest: options.tamperDigest ? "0".repeat(64) : digest,
    stages: [
      { id: "123e4567-e89b-42d3-a456-426614174012", stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: null, decided_by_user_id: null, decision: null },
      { id: "123e4567-e89b-42d3-a456-426614174013", stage_number: 2, approver_roles: ["super_admin"], assigned_to_user_id: null, decided_by_user_id: null, decision: null },
    ],
  };
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("SELECT u.id")) {
      const subject = values[1];
      return { rows: [{ id: subject === "admin-one" ? actorOne : actorTwo }] as Row[] };
    }
    if (sql.includes("FROM approvals") && sql.includes("FOR UPDATE")) {
      return { rows: [{ id: approval, status: state.approvalStatus, requested_by_user_id: requester, resource_id: proposal }] as Row[] };
    }
    if (sql.includes("FROM idfinder_grant_proposals")) {
      return { rows: [{ id: proposal, grant_payload: grant, proposal_sha256: state.digest, status: state.proposalStatus, expires_at: options.expiredProposal ? "2026-12-31T23:59:59Z" : "2027-01-08T00:00:00Z", requested_by_user_id: requester }] as Row[] };
    }
    if (sql.includes("FROM approval_stages")) return { rows: state.stages as Row[] };
    if (sql.startsWith("UPDATE approval_stages")) {
      if (options.raceStageUpdate) return { rows: [] as Row[] };
      const stage = state.stages.find((item) => item.id === values[3]);
      if (!stage || stage.decision !== null) return { rows: [] as Row[] };
      stage.decision = String(values[0]);
      stage.decided_by_user_id = String(values[2]);
      return { rows: [{ id: stage.id }] as Row[] };
    }
    if (sql.startsWith("UPDATE approvals")) state.approvalStatus = String(values[0]);
    if (sql.startsWith("UPDATE idfinder_grant_proposals")) state.proposalStatus = String(values[0]);
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const repo = new PostgresIdFinderGrantProposalRepository(db, () => "123e4567-e89b-42d3-a456-426614174014", () => new Date("2027-01-01T00:00:00Z"));
  return { repo, state, calls, actorOne, actorTwo };
}

test("two distinct Super Admins can approve sequentially and only the second decision is final", async () => {
  const { repo, state } = decisionDatabase();
  const first = await repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "First independent review" });
  assert.equal(first.stageNumber, 1);
  assert.equal(first.finalDecision, false);
  assert.equal(first.status, "pending");
  assert.equal(state.approvalStatus, "pending");
  const second = await repo.decide({ organisationId: org, actorSubject: "admin-two", roles: ["super_admin"] }, approval, { decision: "approved", note: "Second independent review" });
  assert.equal(second.stageNumber, 2);
  assert.equal(second.finalDecision, true);
  assert.equal(second.status, "approved");
  assert.equal(state.approvalStatus, "approved");
  assert.equal(state.proposalStatus, "approved");
});

test("the first Super Admin cannot approve both stages", async () => {
  const { repo, state, calls } = decisionDatabase();
  await repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "First independent review" });
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "Attempted repeat approval" }),
    /idfinder_grant_requires_two_distinct_super_admins/,
  );
  assert.equal(state.stages.filter((stage) => stage.decided_by_user_id === "123e4567-e89b-42d3-a456-426614174010").length, 1);
  assert.equal(calls.filter((call) => call.sql.startsWith("UPDATE approval_stages")).length, 1);
});

test("tampered proposal digest blocks decisions before any approval-stage mutation", async () => {
  const { repo, calls } = decisionDatabase({ tamperDigest: true });
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "Review attempted against tampered data" }),
    /idfinder_grant_proposal_digest_mismatch/,
  );
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE approval_stages")), false);
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE approvals")), false);
  assert.equal(calls.some((call) => call.sql.startsWith("INSERT INTO audit_events")), false);
});

test("a completed approval cannot be decided again", async () => {
  const { repo } = decisionDatabase();
  await repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "rejected", note: "Reject after first review" });
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-two", roles: ["super_admin"] }, approval, { decision: "approved", note: "Attempted decision replay" }),
    /idfinder_grant_approval_not_actionable/,
  );
});


test("requester cannot approve their own proposal even with a Super Admin role", async () => {
  const approvalId = approval;
  const calls: string[] = [];
  // Override the actor lookup in a focused database fake so the approver resolves to the requester.
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push(sql);
    if (sql.includes("SELECT u.id")) return { rows: [{ id: requester }] as Row[] };
    if (sql.includes("FROM approvals") && sql.includes("FOR UPDATE")) return { rows: [{ id: approvalId, status: "pending", requested_by_user_id: requester, resource_id: proposal }] as Row[] };
    if (sql.includes("FROM idfinder_grant_proposals")) return { rows: [{ id: proposal, grant_payload: grant, proposal_sha256: createIdFinderGrantProposalSha256({ proposalId: proposal, organisationId: org, grant }), status: "pending", expires_at: "2027-01-08T00:00:00Z", requested_by_user_id: requester }] as Row[] };
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const ownRepo = new PostgresIdFinderGrantProposalRepository(db, () => "123e4567-e89b-42d3-a456-426614174015", () => new Date("2027-01-01T00:00:00Z"));
  await assert.rejects(
    () => ownRepo.decide({ organisationId: org, actorSubject: "requester", roles: ["super_admin"] }, approval, { decision: "approved", note: "Attempted self-approval" }),
    /idfinder_grant_requester_cannot_approve/,
  );
  assert.equal(calls.some((sql) => sql.startsWith("UPDATE approval_stages")), false);
});

test("a first-stage rejection closes the approval and proposal immediately", async () => {
  const { repo, state } = decisionDatabase();
  const result = await repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "rejected", note: "Rejected during independent review" });
  assert.equal(result.status, "rejected");
  assert.equal(result.finalDecision, true);
  assert.equal(state.approvalStatus, "rejected");
  assert.equal(state.proposalStatus, "rejected");
});


test("an out-of-order second-stage decision is rejected without mutation", async () => {
  const { repo, state, calls } = decisionDatabase();
  state.stages[1]!.decision = "approved";
  state.stages[1]!.decided_by_user_id = "123e4567-e89b-42d3-a456-426614174016";
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "Attempt to repair inconsistent stages" }),
    /idfinder_grant_stage_sequence_invalid/,
  );
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE approval_stages")), false);
  assert.equal(state.approvalStatus, "pending");
});


test("a concurrent stage update is detected and does not finalize the approval", async () => {
  const { repo, state, calls } = decisionDatabase({ raceStageUpdate: true });
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "Concurrent update check" }),
    /idfinder_grant_stage_race/,
  );
  assert.equal(state.approvalStatus, "pending");
  assert.equal(state.proposalStatus, "pending");
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE approvals")), false);
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE idfinder_grant_proposals")), false);
});


test("an expired proposal cannot be decided or mutate approval stages", async () => {
  const { repo, calls, state } = decisionDatabase({ expiredProposal: true });
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "Attempt to approve expired proposal" }),
    /idfinder_grant_proposal_not_actionable/,
  );
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE approval_stages")), false);
  assert.equal(state.approvalStatus, "pending");
  assert.equal(state.proposalStatus, "pending");
});


test("proposal creation rejects the same assigned approver for both independent stages", async () => {
  const repeatedApprover = "123e4567-e89b-42d3-a456-426614174020";
  const { db, calls } = fakeDatabase([
    { stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: repeatedApprover },
    { stage_number: 2, approver_roles: ["super_admin"], assigned_to_user_id: repeatedApprover },
  ]);
  const repo = new PostgresIdFinderGrantProposalRepository(
    db, () => proposal, () => new Date("2027-01-01T00:00:00Z"),
  );
  await assert.rejects(
    () => repo.create(
      { organisationId: org, actorSubject: "super-admin-subject", roles: ["super_admin"] },
      { grant, summary: "Approve restricted ID Finder policy access" },
    ),
    /idfinder_grant_stage_approvers_must_be_distinct/,
  );
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO approvals")), false);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO idfinder_grant_proposals")), false);
});


test("proposal creation rejects assigned users who are not active tenant Super Admins", async () => {
  const { db, calls } = fakeDatabase([
    { stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: "123e4567-e89b-42d3-a456-426614174021" },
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
    /idfinder_grant_assigned_approver_ineligible/,
  );
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO approvals")), false);
  const assignedLookup = calls.find((call) => call.sql.includes("ANY($2::uuid[])"));
  assert.ok(assignedLookup);
  assert.match(assignedLookup.sql, /r\\.role='super_admin' AND r\\.division_id IS NULL/);
  assert.match(assignedLookup.sql, /FOR SHARE OF u,m,o,r/);
});


test("an approver reserved for the later stage cannot approve the earlier stage", async () => {
  const { repo, state, calls, actorOne } = decisionDatabase();
  state.stages[1]!.assigned_to_user_id = actorOne;
  await assert.rejects(
    () => repo.decide({ organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] }, approval, { decision: "approved", note: "Attempt to approve the unassigned first stage" }),
    /idfinder_grant_approver_reserved_for_other_stage/,
  );
  assert.equal(calls.some((call) => call.sql.startsWith("UPDATE approval_stages")), false);
  assert.equal(state.stages[0]!.decision, null);
});


test("requester and approver identity queries require the organisation-wide Super Admin role", async () => {
  const { repo, calls } = decisionDatabase();
  await repo.decide(
    { organisationId: org, actorSubject: "admin-one", roles: ["super_admin"] },
    approval,
    { decision: "approved", note: "Verify global Super Admin authority" },
  );
  const actorLookup = calls.find((call) => call.sql.includes("JOIN user_roles r"));
  assert.ok(actorLookup);
  assert.match(actorLookup.sql, /r\.role='super_admin' AND r\.division_id IS NULL/);
  assert.match(actorLookup.sql, /FOR SHARE OF u,m,o,r/);
});

test("proposal creation requires and locks an organisation-wide Super Admin identity", async () => {
  const { db, calls } = fakeDatabase();
  const ids = [proposal, approval, "123e4567-e89b-42d3-a456-426614174030", "123e4567-e89b-42d3-a456-426614174031", "123e4567-e89b-42d3-a456-426614174032", "123e4567-e89b-42d3-a456-426614174033", "123e4567-e89b-42d3-a456-426614174034"];
  let index = 0;
  const repo = new PostgresIdFinderGrantProposalRepository(
    db, () => ids[index++]!, () => new Date("2027-01-01T00:00:00Z"),
  );
  await repo.create(
    { organisationId: org, actorSubject: "super-admin-subject", roles: ["super_admin"] },
    { grant, summary: "Verify organisation-wide approval authority" },
  );
  const actorLookup = calls.find((call) => call.sql.includes("JOIN user_roles r"));
  assert.ok(actorLookup);
  assert.match(actorLookup.sql, /r\\.role='super_admin' AND r\\.division_id IS NULL/);
  assert.match(actorLookup.sql, /FOR SHARE OF u,m,o,r/);
});



test("final capability evidence is re-read from locked approved records and active global approvers", async () => {
  const digest = createIdFinderGrantProposalSha256({ proposalId: proposal, organisationId: org, grant });
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("FROM idfinder_grant_proposals p") && sql.includes("JOIN approvals a")) {
      return { rows: [{
        proposal_id: proposal, grant_payload: grant, proposal_sha256: digest,
        proposal_status: "approved", approval_status: "approved",
        requester_subject: "requester-subject", expires_at: "2027-01-08T00:00:00Z",
      }] as Row[] };
    }
    if (sql.includes("FROM approval_stages s")) {
      return { rows: [
        { stage_number: 1, decision: "approved", decided_by_subject: "approver-one" },
        { stage_number: 2, decision: "approved", decided_by_subject: "approver-two" },
      ] as Row[] };
    }
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const repo = new PostgresIdFinderGrantProposalRepository(db);
  const evidence = await repo.getApprovedCapabilityEvidence(
    { organisationId: org, actorSubject: "approver-two", roles: ["super_admin"] },
    approval,
  );
  assert.equal(evidence.proposalSha256, digest);
  assert.equal(evidence.requesterSubject, "requester-subject");
  assert.equal(evidence.firstApproverSubject, "approver-one");
  assert.equal(evidence.secondApproverSubject, "approver-two");
  assert.equal(evidence.staffSubject, grant.staffSubject);
  assert.match(calls[0]!.sql, /requester_role\.role='super_admin'/);
  assert.match(calls[0]!.sql, /a\.requested_by_user_id=p\.requested_by_user_id/);
  assert.match(calls[0]!.sql, /a\.resource_id=p\.id::text/);
  assert.match(calls[0]!.sql, /FOR SHARE OF p,a,requester,requester_membership,requester_organisation,requester_role/);
  assert.match(calls[1]!.sql, /r\.role='super_admin' AND r\.division_id IS NULL/);
  assert.match(calls[1]!.sql, /FOR SHARE OF s,u,m,o,r/);
});

test("final capability evidence fails closed when either approval stage is not approved", async () => {
  const digest = createIdFinderGrantProposalSha256({ proposalId: proposal, organisationId: org, grant });
  const query = async <Row>(sql: string) => {
    if (sql.includes("FROM idfinder_grant_proposals p") && sql.includes("JOIN approvals a")) {
      return { rows: [{
        proposal_id: proposal, grant_payload: grant, proposal_sha256: digest,
        proposal_status: "approved", approval_status: "approved",
        requester_subject: "requester-subject",
      }] as Row[] };
    }
    if (sql.includes("FROM approval_stages s")) {
      return { rows: [
        { stage_number: 1, decision: "approved", decided_by_subject: "approver-one" },
        { stage_number: 2, decision: "pending", decided_by_subject: null },
      ] as Row[] };
    }
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const repo = new PostgresIdFinderGrantProposalRepository(db);
  await assert.rejects(
    () => repo.getApprovedCapabilityEvidence(
      { organisationId: org, actorSubject: "approver-one", roles: ["super_admin"] }, approval,
    ),
    /idfinder_grant_two_distinct_approvals_not_confirmed/,
  );
});


test("final capability evidence rejects an expired approved proposal", async () => {
  const digest = createIdFinderGrantProposalSha256({ proposalId: proposal, organisationId: org, grant });
  const query = async <Row>(sql: string) => {
    if (sql.includes("FROM idfinder_grant_proposals p") && sql.includes("JOIN approvals a")) {
      return { rows: [{
        proposal_id: proposal, grant_payload: grant, proposal_sha256: digest,
        proposal_status: "approved", approval_status: "approved",
        requester_subject: "requester-subject", expires_at: "2026-12-31T23:59:59Z",
      }] as Row[] };
    }
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const repo = new PostgresIdFinderGrantProposalRepository(
    db, undefined, () => new Date("2027-01-01T00:00:00Z"),
  );
  await assert.rejects(
    () => repo.getApprovedCapabilityEvidence(
      { organisationId: org, actorSubject: "approver-one", roles: ["super_admin"] }, approval,
    ),
    /idfinder_grant_final_approval_not_confirmed/,
  );
});



test("revocation proposal persists only a tenant-matched grant snapshot with its verified digest", async () => {
  const { db, calls } = fakeDatabase();
  const persistedGrant = {
    id: "123e4567-e89b-42d3-a456-426614174020",
    staffSubject: "staff-subject-02",
    organisationId: org,
    permission: "idfinder.policy.read",
    customerSubject: null,
    grantedBySubject: "requester-subject",
    firstApproverSubject: "approver-subject-one",
    secondApproverSubject: "approver-subject-two",
    reason: "Approved restricted policy review",
    approvalReference: "ARF-IDF-REV-001",
    effectiveAt: "2027-01-01T00:00:00.000Z",
    expiresAt: "2027-01-08T00:00:00.000Z",
  };
  const digest = createIdFinderPersistedGrantSha256(persistedGrant)!;
  const ids = [
    "123e4567-e89b-42d3-a456-426614174021",
    "123e4567-e89b-42d3-a456-426614174022",
    "123e4567-e89b-42d3-a456-426614174023",
    "123e4567-e89b-42d3-a456-426614174024",
    "123e4567-e89b-42d3-a456-426614174025",
    "123e4567-e89b-42d3-a456-426614174026",
  ];
  let index = 0;
  const repo = new PostgresIdFinderGrantProposalRepository(db, () => ids[index++]!, () => new Date("2027-01-01T00:00:00Z"));
  const result = await repo.createRevocation(
    { organisationId: org, actorSubject: "requester-subject", roles: ["super_admin"] },
    {
      grant: persistedGrant,
      grantSha256: digest,
      reason: "Staff access is no longer required",
      approvalReference: "ARF-IDF-REV-001",
      summary: "Revoke the obsolete staff grant",
    },
  );
  assert.equal(result.status, "pending");
  assert.equal(result.grantSha256, digest);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO approvals")).length, 1);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO idfinder_grant_revocation_proposals")).length, 1);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO approval_stages")).length, 2);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO audit_events")).length, 1);
});

test("revocation proposal rejects a browser-substituted grant fingerprint", async () => {
  const { db, calls } = fakeDatabase();
  const persistedGrant = {
    id: "123e4567-e89b-42d3-a456-426614174020",
    staffSubject: "staff-subject-02",
    organisationId: org,
    permission: "idfinder.policy.read",
    customerSubject: null,
    grantedBySubject: "requester-subject",
    firstApproverSubject: "approver-subject-one",
    secondApproverSubject: "approver-subject-two",
    reason: "Approved restricted policy review",
    approvalReference: "ARF-IDF-REV-001",
    effectiveAt: "2027-01-01T00:00:00.000Z",
    expiresAt: "2027-01-08T00:00:00.000Z",
  };
  const repo = new PostgresIdFinderGrantProposalRepository(db);
  await assert.rejects(() => repo.createRevocation(
    { organisationId: org, actorSubject: "requester-subject", roles: ["super_admin"] },
    {
      grant: persistedGrant,
      grantSha256: "0".repeat(64),
      reason: "Staff access is no longer required",
      approvalReference: "ARF-IDF-REV-001",
      summary: "Revoke the obsolete staff grant",
    },
  ), /idfinder_grant_revoke_snapshot_digest_mismatch/);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO approvals")), false);
});


function revocationDecisionDatabase() {
  const requesterId = "123e4567-e89b-42d3-a456-426614174030";
  const approverOneId = "123e4567-e89b-42d3-a456-426614174031";
  const approverTwoId = "123e4567-e89b-42d3-a456-426614174032";
  const persistedGrant = {
    id: "123e4567-e89b-42d3-a456-426614174033",
    staffSubject: "staff-revoke-target",
    organisationId: org,
    permission: "idfinder.policy.read",
    customerSubject: null,
    grantedBySubject: "grant-creator",
    firstApproverSubject: "grant-approver-one",
    secondApproverSubject: "grant-approver-two",
    reason: "Original approved staff access",
    approvalReference: "ARF-IDF-GRANT-001",
    effectiveAt: "2027-01-01T00:00:00.000Z",
    expiresAt: "2027-01-08T00:00:00.000Z",
  };
  const digest = createIdFinderPersistedGrantSha256(persistedGrant)!;
  const state = {
    approvalStatus: "pending",
    proposalStatus: "pending",
    stages: [
      { id: "123e4567-e89b-42d3-a456-426614174034", stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: null, decided_by_user_id: null as string | null, decision: null as string | null },
      { id: "123e4567-e89b-42d3-a456-426614174035", stage_number: 2, approver_roles: ["super_admin"], assigned_to_user_id: null, decided_by_user_id: null as string | null, decision: null as string | null },
    ],
  };
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("SELECT u.id")) {
      const subject = values[1];
      const id = subject === "approver-one" ? approverOneId : subject === "approver-two" ? approverTwoId : requesterId;
      return { rows: [{ id }] as Row[] };
    }
    if (sql.includes("FROM approvals") && sql.includes("FOR UPDATE")) {
      return { rows: [{ id: approval, status: state.approvalStatus, requested_by_user_id: requesterId, resource_id: proposal }] as Row[] };
    }
    if (sql.includes("FROM idfinder_grant_revocation_proposals")) {
      return { rows: [{
        id: proposal, grant_snapshot: persistedGrant, grant_sha256: digest,
        status: state.proposalStatus, expires_at: "2027-01-08T00:00:00Z",
        requested_by_user_id: requesterId,
      }] as Row[] };
    }
    if (sql.includes("FROM approval_stages")) return { rows: state.stages as Row[] };
    if (sql.startsWith("UPDATE approval_stages")) {
      const stage = state.stages.find((item) => item.id === values[3]);
      if (!stage || stage.decision !== null) return { rows: [] as Row[] };
      stage.decision = String(values[0]);
      stage.decided_by_user_id = String(values[2]);
      return { rows: [{ id: stage.id }] as Row[] };
    }
    if (sql.startsWith("UPDATE approvals")) state.approvalStatus = String(values[0]);
    if (sql.startsWith("UPDATE idfinder_grant_revocation_proposals")) state.proposalStatus = String(values[0]);
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const repo = new PostgresIdFinderGrantProposalRepository(db, () => "123e4567-e89b-42d3-a456-426614174036", () => new Date("2027-01-01T00:00:00Z"));
  return { repo, state, calls };
}

test("revocation requires two different Super Admins and only stage two finalizes it", async () => {
  const { repo, state } = revocationDecisionDatabase();
  const first = await repo.decideRevocation(
    { organisationId: org, actorSubject: "approver-one", roles: ["super_admin"] },
    approval, { decision: "approved", note: "Independent revocation review one" },
  );
  assert.equal(first.stageNumber, 1);
  assert.equal(first.finalDecision, false);
  assert.equal(state.proposalStatus, "pending");
  const second = await repo.decideRevocation(
    { organisationId: org, actorSubject: "approver-two", roles: ["super_admin"] },
    approval, { decision: "approved", note: "Independent revocation review two" },
  );
  assert.equal(second.stageNumber, 2);
  assert.equal(second.finalDecision, true);
  assert.equal(second.status, "approved");
  assert.equal(state.approvalStatus, "approved");
  assert.equal(state.proposalStatus, "approved");
});

test("revocation requester cannot approve and the first approver cannot approve twice", async () => {
  const { repo, calls } = revocationDecisionDatabase();
  await assert.rejects(
    () => repo.decideRevocation(
      { organisationId: org, actorSubject: "requester", roles: ["super_admin"] },
      approval, { decision: "approved", note: "Requester attempts self approval" },
    ),
    /idfinder_grant_revoke_requester_cannot_approve/,
  );
  await repo.decideRevocation(
    { organisationId: org, actorSubject: "approver-one", roles: ["super_admin"] },
    approval, { decision: "approved", note: "First independent revocation review" },
  );
  await assert.rejects(
    () => repo.decideRevocation(
      { organisationId: org, actorSubject: "approver-one", roles: ["super_admin"] },
      approval, { decision: "approved", note: "Same approver attempts second stage" },
    ),
    /idfinder_grant_revoke_requires_two_distinct_super_admins/,
  );
  assert.equal(calls.filter((call) => call.sql.startsWith("UPDATE approval_stages")).length, 1);
});
