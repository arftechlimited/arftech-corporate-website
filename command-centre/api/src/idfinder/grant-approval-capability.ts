import { randomUUID } from "node:crypto";
import { importPKCS8, SignJWT } from "jose";

export const IDFINDER_GRANT_CAPABILITY_ISSUER = "https://command-centre.arftech.com.ng";
export const IDFINDER_GRANT_CAPABILITY_AUDIENCE = "arftech-platform-api:idfinder-grant-capability";
export const IDFINDER_GRANT_CAPABILITY_PURPOSE = "idfinder-grant-approved-action";
export const IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS = 30;

export interface IdFinderApprovedGrantEvidence {
  proposalId: string;
  organisationId: string;
  proposalSha256: string;
  requesterSubject: string;
  firstApproverSubject: string;
  secondApproverSubject: string;
  staffSubject: string;
  permission: string;
  customerSubject: string | null;
  approvalStatus: "approved";
  stageDecisions: readonly [
    { decision: "approved"; decidedBySubject: string },
    { decision: "approved"; decidedBySubject: string },
  ];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const PERMISSIONS = new Set([
  "idfinder.policy.read",
  "idfinder.workflow_metadata.read",
  "idfinder.consent_support.read",
  "idfinder.reconciliation_queue.read",
  "idfinder.reconciliation_evidence.record",
  "idfinder.reconciliation_evidence.review",
]);

function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 &&
    value.length <= max && value.trim() === value;
}

/**
 * Signs a narrowly scoped, short-lived capability only from evidence loaded
 * and locked by the Command Centre proposal repository after final approval.
 * Never call this with request-body or browser-supplied approval evidence.
 */
export async function createIdFinderGrantApprovalCapability(
  evidence: IdFinderApprovedGrantEvidence,
  privateKeyPem: string | undefined,
  now = Date.now(),
): Promise<string | null> {
  if (!evidence || evidence.approvalStatus !== "approved" ||
      !UUID.test(evidence.proposalId) ||
      !validText(evidence.organisationId, 160) ||
      !SHA256.test(evidence.proposalSha256) ||
      !validText(evidence.requesterSubject, 255) ||
      !validText(evidence.firstApproverSubject, 255) ||
      !validText(evidence.secondApproverSubject, 255) ||
      !validText(evidence.staffSubject, 160) ||
      !PERMISSIONS.has(evidence.permission) ||
      (evidence.customerSubject !== null && !validText(evidence.customerSubject, 160)) ||
      (evidence.permission === "idfinder.policy.read" ? evidence.customerSubject !== null : evidence.customerSubject === null) ||
      evidence.requesterSubject === evidence.firstApproverSubject ||
      evidence.requesterSubject === evidence.secondApproverSubject ||
      evidence.firstApproverSubject === evidence.secondApproverSubject ||
      evidence.staffSubject === evidence.requesterSubject ||
      evidence.staffSubject === evidence.firstApproverSubject ||
      evidence.staffSubject === evidence.secondApproverSubject ||
      !Array.isArray(evidence.stageDecisions) || evidence.stageDecisions.length !== 2 ||
      evidence.stageDecisions[0]?.decision !== "approved" ||
      evidence.stageDecisions[1]?.decision !== "approved" ||
      evidence.stageDecisions[0]?.decidedBySubject !== evidence.firstApproverSubject ||
      evidence.stageDecisions[1]?.decidedBySubject !== evidence.secondApproverSubject ||
      !validText(privateKeyPem, 16384) || !privateKeyPem.includes("BEGIN PRIVATE KEY") ||
      !Number.isSafeInteger(now) || now < 0) {
    return null;
  }

  try {
    const key = await importPKCS8(privateKeyPem, "RS256");
    const issuedAt = Math.floor(now / 1000);
    return await new SignJWT({
      purpose: IDFINDER_GRANT_CAPABILITY_PURPOSE,
      action: "grant.create",
      organisation_id: evidence.organisationId,
      proposal_id: evidence.proposalId,
      proposal_sha256: evidence.proposalSha256,
      requester_subject: evidence.requesterSubject,
      first_approver_subject: evidence.firstApproverSubject,
      second_approver_subject: evidence.secondApproverSubject,
      staff_subject: evidence.staffSubject,
      permission: evidence.permission,
      customer_subject: evidence.customerSubject,
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(IDFINDER_GRANT_CAPABILITY_ISSUER)
      .setAudience(IDFINDER_GRANT_CAPABILITY_AUDIENCE)
      .setSubject(evidence.staffSubject)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS)
      .sign(key);
  } catch {
    return null;
  }
}
