import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  canonicalIdFinderGrantCapability,
  createIdFinderPersistedGrantSha256,
  createIdFinderGrantApprovalCapability,
  canonicalIdFinderGrantRevocationCapability,
  createIdFinderGrantRevocationCapability,
  IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS,
  IDFINDER_GRANT_CAPABILITY_VERSION,
} from "./grant-approval-capability.js";

const now = Date.parse("2027-01-01T12:00:00.000Z");
const key = randomBytes(32).toString("base64url");
const evidence = {
  proposalId: "33333333-3333-4333-8333-333333333333",
  organisationId: "arftech-org-001",
  proposalSha256: "a".repeat(64),
  requesterSubject: "admin-requester",
  firstApproverSubject: "admin-approver-one",
  secondApproverSubject: "admin-approver-two",
  staffSubject: "support-agent",
  permission: "idfinder.policy.read",
  customerSubject: null,
  reason: "Approved temporary policy support",
  approvalReference: "CC-APPROVAL-2027-001",
  effectiveAt: "2027-01-01T12:00:00.000Z",
  expiresAt: "2027-01-02T12:00:00.000Z",
  approvalStatus: "approved" as const,
  stageDecisions: [
    { decision: "approved" as const, decidedBySubject: "admin-approver-one" },
    { decision: "approved" as const, decidedBySubject: "admin-approver-two" },
  ] as const,
};

test("creates a short-lived HMAC capability bound to both approval stages and the complete grant", () => {
  const capability = createIdFinderGrantApprovalCapability(evidence, key, now);
  assert.ok(capability);
  assert.equal(capability.version, IDFINDER_GRANT_CAPABILITY_VERSION);
  assert.equal(capability.action, "grant.create");
  assert.equal(capability.expiresAt - capability.issuedAt, IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS);
  assert.match(capability.jti, /^[0-9a-f-]{36}$/);
  const expected = createHmac("sha256", Buffer.from(key, "base64url"))
    .update(canonicalIdFinderGrantCapability({
      version: capability.version, jti: capability.jti, action: capability.action,
      organisationId: capability.organisationId, proposalId: capability.proposalId,
      proposalSha256: capability.proposalSha256, requesterSubject: capability.requesterSubject,
      firstApproverSubject: capability.firstApproverSubject,
      secondApproverSubject: capability.secondApproverSubject, staffSubject: capability.staffSubject,
      permission: capability.permission, customerSubject: capability.customerSubject,
      reason: capability.reason, approvalReference: capability.approvalReference,
      effectiveAt: capability.effectiveAt, grantExpiresAt: capability.grantExpiresAt,
      issuedAt: capability.issuedAt, expiresAt: capability.expiresAt,
    }), "utf8").digest();
  assert.equal(timingSafeEqual(expected, Buffer.from(capability.signatureHex, "hex")), true);
});

test("fails closed if either approval stage is not approved", () => {
  const invalidEvidence = {
    ...evidence,
    stageDecisions: [
      evidence.stageDecisions[0],
      { decision: "rejected" as const, decidedBySubject: "admin-approver-two" },
    ] as never,
  };
  assert.equal(createIdFinderGrantApprovalCapability(invalidEvidence, key, now), null);
});

test("rejects repeated approvers and requester or recipient overlap", () => {
  assert.equal(createIdFinderGrantApprovalCapability({
    ...evidence, secondApproverSubject: evidence.firstApproverSubject,
    stageDecisions: [
      evidence.stageDecisions[0],
      { decision: "approved" as const, decidedBySubject: evidence.firstApproverSubject },
    ] as const,
  }, key, now), null);
  assert.equal(createIdFinderGrantApprovalCapability({
    ...evidence, staffSubject: evidence.firstApproverSubject,
  }, key, now), null);
  assert.equal(createIdFinderGrantApprovalCapability({
    ...evidence, requesterSubject: evidence.secondApproverSubject,
  }, key, now), null);
});

test("rejects scope mismatch, malformed digest, and expired grant window", () => {
  assert.equal(createIdFinderGrantApprovalCapability({
    ...evidence, permission: "idfinder.workflow_metadata.read",
  }, key, now), null);
  assert.equal(createIdFinderGrantApprovalCapability({
    ...evidence, proposalSha256: "not-a-digest",
  }, key, now), null);
  assert.equal(createIdFinderGrantApprovalCapability({
    ...evidence, expiresAt: "2027-01-01T11:00:00.000Z",
  }, key, now), null);
});

test("requires a dedicated 32-byte base64url key", () => {
  assert.equal(createIdFinderGrantApprovalCapability(evidence, undefined, now), null);
  assert.equal(createIdFinderGrantApprovalCapability(evidence, "short", now), null);
  assert.equal(createIdFinderGrantApprovalCapability(evidence, Buffer.alloc(32).toString("base64"), now), null);
});

test("canonical capability binds every immutable grant and approval field", () => {
  const capability = createIdFinderGrantApprovalCapability(evidence, key, now);
  assert.ok(capability);
  const original = canonicalIdFinderGrantCapability({
    version: capability.version, jti: capability.jti, action: capability.action,
    organisationId: capability.organisationId, proposalId: capability.proposalId,
    proposalSha256: capability.proposalSha256, requesterSubject: capability.requesterSubject,
    firstApproverSubject: capability.firstApproverSubject,
    secondApproverSubject: capability.secondApproverSubject, staffSubject: capability.staffSubject,
    permission: capability.permission, customerSubject: capability.customerSubject,
    reason: capability.reason, approvalReference: capability.approvalReference,
    effectiveAt: capability.effectiveAt, grantExpiresAt: capability.grantExpiresAt,
    issuedAt: capability.issuedAt, expiresAt: capability.expiresAt,
  });
  assert.notEqual(original, original.replace("Approved temporary policy support", "Altered reason"));
  assert.notEqual(original, original.replace("admin-approver-two", "attacker"));
});


const revocationEvidence = {
  grantId: "44444444-4444-4444-8444-444444444444",
  organisationId: "arftech-org-001",
  grantSha256: "b".repeat(64),
  staffSubject: "support-agent",
  requesterSubject: "admin-revoke-requester",
  firstApproverSubject: "admin-revoke-approver-one",
  secondApproverSubject: "admin-revoke-approver-two",
  reason: "Staff access no longer required",
  approvalReference: "CC-REVOKE-2027-001",
  approvalStatus: "approved" as const,
  stageDecisions: [
    { decision: "approved" as const, decidedBySubject: "admin-revoke-approver-one" },
    { decision: "approved" as const, decidedBySubject: "admin-revoke-approver-two" },
  ] as const,
};

test("creates a separately scoped short-lived grant revocation capability", () => {
  const capability = createIdFinderGrantRevocationCapability(revocationEvidence, key, now);
  assert.ok(capability);
  assert.equal(capability.action, "grant.revoke");
  assert.equal(capability.grantId, revocationEvidence.grantId);
  assert.equal(capability.expiresAt - capability.issuedAt, IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS);
  const expected = createHmac("sha256", Buffer.from(key, "base64url"))
    .update(canonicalIdFinderGrantRevocationCapability({
      version: capability.version,
      jti: capability.jti,
      action: capability.action,
      grantId: capability.grantId,
      organisationId: capability.organisationId,
      grantSha256: capability.grantSha256,
      staffSubject: capability.staffSubject,
      requesterSubject: capability.requesterSubject,
      firstApproverSubject: capability.firstApproverSubject,
      secondApproverSubject: capability.secondApproverSubject,
      reason: capability.reason,
      approvalReference: capability.approvalReference,
      issuedAt: capability.issuedAt,
      expiresAt: capability.expiresAt,
    }), "utf8").digest();
  assert.equal(timingSafeEqual(expected, Buffer.from(capability.signatureHex, "hex")), true);
});

test("fails closed for malformed or unapproved revocation evidence", () => {
  assert.equal(createIdFinderGrantRevocationCapability({
    ...revocationEvidence, approvalStatus: "pending" as never,
  }, key, now), null);
  assert.equal(createIdFinderGrantRevocationCapability({
    ...revocationEvidence, grantSha256: "invalid",
  }, key, now), null);
  assert.equal(createIdFinderGrantRevocationCapability({
    ...revocationEvidence, grantId: "not-a-uuid",
  }, key, now), null);
  assert.equal(createIdFinderGrantRevocationCapability({
    ...revocationEvidence, secondApproverSubject: "admin-revoke-approver-one",
    stageDecisions: [
      revocationEvidence.stageDecisions[0],
      { decision: "approved" as const, decidedBySubject: "admin-revoke-approver-one" },
    ] as const,
  }, key, now), null);
  assert.equal(createIdFinderGrantRevocationCapability(revocationEvidence, undefined, now), null);
});


test("computes a stable digest over immutable persisted grant fields", () => {
  const grant = {
    id: "55555555-5555-4555-8555-555555555555",
    staffSubject: "support-agent",
    organisationId: "arftech-org-001",
    permission: "idfinder.policy.read",
    customerSubject: null,
    grantedBySubject: "admin-requester",
    firstApproverSubject: "admin-approver-one",
    secondApproverSubject: "admin-approver-two",
    reason: "Approved temporary policy support",
    approvalReference: "CC-APPROVAL-2027-001",
    effectiveAt: "2027-01-01T12:00:00.000Z",
    expiresAt: "2027-01-02T12:00:00.000Z",
  };
  const digest = createIdFinderPersistedGrantSha256(grant);
  assert.match(digest ?? "", /^[0-9a-f]{64}$/);
  assert.equal(createIdFinderPersistedGrantSha256(grant), digest);
  assert.notEqual(createIdFinderPersistedGrantSha256({
    ...grant, reason: "Different approved reason",
  }), digest);
  assert.notEqual(createIdFinderPersistedGrantSha256({
    ...grant, firstApproverSubject: "admin-requester",
  }), digest);
  assert.notEqual(createIdFinderPersistedGrantSha256({
    ...grant, secondApproverSubject: "different-approver",
  }), digest);
});


test("rejects a revocation where the staff recipient overlaps the requester or either approver", () => {
  for (const staffSubject of [
    revocationEvidence.requesterSubject,
    revocationEvidence.firstApproverSubject,
    revocationEvidence.secondApproverSubject,
  ]) {
    assert.equal(createIdFinderGrantRevocationCapability({
      ...revocationEvidence, staffSubject,
    }, key, now), null);
  }
});
