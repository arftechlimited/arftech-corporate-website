import test from "node:test";
import assert from "node:assert/strict";
import { exportPKCS8, exportSPKI, generateKeyPair, importSPKI, jwtVerify } from "jose";
import {
  createIdFinderGrantApprovalCapability,
  IDFINDER_GRANT_CAPABILITY_AUDIENCE,
  IDFINDER_GRANT_CAPABILITY_ISSUER,
  IDFINDER_GRANT_CAPABILITY_PURPOSE,
} from "./grant-approval-capability.js";

const now = Date.parse("2027-01-01T12:00:00.000Z");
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
  approvalStatus: "approved" as const,
  stageDecisions: [
    { decision: "approved" as const, decidedBySubject: "admin-approver-one" },
    { decision: "approved" as const, decidedBySubject: "admin-approver-two" },
  ] as const,
};

test("signs a 30-second proposal- and digest-bound capability after two distinct approvals", async () => {
  const pair = await generateKeyPair("RS256");
  const privateKeyPem = await exportPKCS8(pair.privateKey);
  const publicKeyPem = await exportSPKI(pair.publicKey);
  const token = await createIdFinderGrantApprovalCapability(evidence, privateKeyPem, now);
  assert.ok(token);
  const key = await importSPKI(publicKeyPem, "RS256");
  const verified = await jwtVerify(token, key, {
    issuer: IDFINDER_GRANT_CAPABILITY_ISSUER,
    audience: IDFINDER_GRANT_CAPABILITY_AUDIENCE,
    algorithms: ["RS256"],
    currentDate: new Date(now),
    clockTolerance: 0,
  });
  assert.deepEqual(
    { alg: verified.protectedHeader.alg, typ: verified.protectedHeader.typ },
    { alg: "RS256", typ: "JWT" },
  );
  assert.deepEqual(
    { ...verified.payload, jti: undefined },
    {
      purpose: IDFINDER_GRANT_CAPABILITY_PURPOSE,
      action: "grant.create",
      proposal_id: evidence.proposalId,
      proposal_sha256: evidence.proposalSha256,
      requester_subject: evidence.requesterSubject,
      first_approver_subject: evidence.firstApproverSubject,
      second_approver_subject: evidence.secondApproverSubject,
      staff_subject: evidence.staffSubject,
      permission: evidence.permission,
      customer_subject: null,
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + 30,
    },
  );
  assert.equal(typeof verified.payload.jti, "string");
});

test("fails closed if either stage is not approved", async () => {
  const pair = await generateKeyPair("RS256");
  const privateKeyPem = await exportPKCS8(pair.privateKey);
  const invalidEvidence = {
    ...evidence,
    stageDecisions: [
      evidence.stageDecisions[0],
      { decision: "rejected" as const, decidedBySubject: "admin-approver-two" },
    ] as never,
  };
  assert.equal(await createIdFinderGrantApprovalCapability(invalidEvidence, privateKeyPem, now), null);
});

test("rejects the same administrator approving both stages", async () => {
  const pair = await generateKeyPair("RS256");
  const privateKeyPem = await exportPKCS8(pair.privateKey);
  const invalidEvidence = {
    ...evidence,
    secondApproverSubject: evidence.firstApproverSubject,
    stageDecisions: [
      evidence.stageDecisions[0],
      { decision: "approved" as const, decidedBySubject: evidence.firstApproverSubject },
    ] as const,
  };
  assert.equal(await createIdFinderGrantApprovalCapability(invalidEvidence, privateKeyPem, now), null);
});

test("rejects requester or recipient overlap with an approver", async () => {
  const pair = await generateKeyPair("RS256");
  const privateKeyPem = await exportPKCS8(pair.privateKey);
  assert.equal(await createIdFinderGrantApprovalCapability({
    ...evidence, staffSubject: evidence.firstApproverSubject,
  }, privateKeyPem, now), null);
  assert.equal(await createIdFinderGrantApprovalCapability({
    ...evidence, requesterSubject: evidence.secondApproverSubject,
  }, privateKeyPem, now), null);
});

test("rejects customer-scope mismatch and malformed digest", async () => {
  const pair = await generateKeyPair("RS256");
  const privateKeyPem = await exportPKCS8(pair.privateKey);
  assert.equal(await createIdFinderGrantApprovalCapability({
    ...evidence, permission: "idfinder.workflow_metadata.read",
  }, privateKeyPem, now), null);
  assert.equal(await createIdFinderGrantApprovalCapability({
    ...evidence, proposalSha256: "not-a-digest",
  }, privateKeyPem, now), null);
});

test("does not sign when the dedicated private key is unavailable", async () => {
  assert.equal(await createIdFinderGrantApprovalCapability(evidence, undefined, now), null);
});
