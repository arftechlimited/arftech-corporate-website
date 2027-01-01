import { createHash, createHmac, randomUUID } from "node:crypto";

export const IDFINDER_GRANT_CAPABILITY_VERSION = "arftech-idfinder-grant-capability-v2";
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
  reason: string;
  approvalReference: string;
  effectiveAt: string;
  expiresAt: string;
  approvalStatus: "approved";
  stageDecisions: readonly [
    { decision: "approved"; decidedBySubject: string },
    { decision: "approved"; decidedBySubject: string },
  ];
}

export interface IdFinderGrantCapabilityEnvelope {
  version: typeof IDFINDER_GRANT_CAPABILITY_VERSION;
  jti: string;
  action: "grant.create";
  organisationId: string;
  proposalId: string;
  proposalSha256: string;
  requesterSubject: string;
  firstApproverSubject: string;
  secondApproverSubject: string;
  staffSubject: string;
  permission: string;
  customerSubject: string | null;
  reason: string;
  approvalReference: string;
  effectiveAt: string;
  grantExpiresAt: string;
  issuedAt: number;
  expiresAt: number;
  signatureHex: string;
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
    value.length <= max && value.trim() === value && !/[\\r\\n]/.test(value);
}

/** Canonical UTF-8 format mirrored exactly by the PostgreSQL verifier. */
export function canonicalIdFinderGrantCapability(envelope: Omit<IdFinderGrantCapabilityEnvelope, "signatureHex">): string {
  return [
    IDFINDER_GRANT_CAPABILITY_VERSION,
    envelope.jti,
    envelope.action,
    envelope.organisationId,
    envelope.proposalId,
    envelope.proposalSha256,
    envelope.requesterSubject,
    envelope.firstApproverSubject,
    envelope.secondApproverSubject,
    envelope.staffSubject,
    envelope.permission,
    envelope.customerSubject ?? "",
    envelope.reason,
    envelope.approvalReference,
    envelope.effectiveAt,
    envelope.grantExpiresAt,
    String(envelope.issuedAt),
    String(envelope.expiresAt),
  ].join("\n");
}

/**
 * Produces an opaque, short-lived HMAC capability for a future database-side
 * verifier. The HMAC key belongs only to the Command Centre and protected DB
 * verifier; never pass it to the Staff Worker or accept it from a request.
 */
export function createIdFinderGrantApprovalCapability(
  evidence: IdFinderApprovedGrantEvidence,
  hmacKeyBase64Url: string | undefined,
  now = Date.now(),
): IdFinderGrantCapabilityEnvelope | null {
  if (!evidence || evidence.approvalStatus !== "approved" ||
      !UUID.test(evidence.proposalId) || !validText(evidence.organisationId, 160) ||
      !SHA256.test(evidence.proposalSha256) ||
      !validText(evidence.requesterSubject, 160) ||
      !validText(evidence.firstApproverSubject, 160) ||
      !validText(evidence.secondApproverSubject, 160) ||
      !validText(evidence.staffSubject, 160) ||
      !PERMISSIONS.has(evidence.permission) ||
      (evidence.customerSubject !== null && !validText(evidence.customerSubject, 160)) ||
      (evidence.permission === "idfinder.policy.read" ? evidence.customerSubject !== null : evidence.customerSubject === null) ||
      !validText(evidence.reason, 500) || !validText(evidence.approvalReference, 160) ||
      !validText(evidence.effectiveAt, 40) || !validText(evidence.expiresAt, 40) ||
      !Number.isFinite(Date.parse(evidence.effectiveAt)) ||
      !Number.isFinite(Date.parse(evidence.expiresAt)) ||
      Date.parse(evidence.expiresAt) <= Date.parse(evidence.effectiveAt) ||
      evidence.staffSubject === evidence.requesterSubject ||
      evidence.staffSubject === evidence.firstApproverSubject ||
      evidence.staffSubject === evidence.secondApproverSubject ||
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
      !validText(hmacKeyBase64Url, 128) || !/^[A-Za-z0-9_-]{43}$/.test(hmacKeyBase64Url) ||
      !Number.isSafeInteger(now) || now < 0) return null;

  try {
    const key = Buffer.from(hmacKeyBase64Url, "base64url");
    if (key.length !== 32) return null;
    const issuedAt = Math.floor(now / 1000);
    const unsigned = {
      version: IDFINDER_GRANT_CAPABILITY_VERSION,
      jti: randomUUID(),
      action: "grant.create" as const,
      organisationId: evidence.organisationId,
      proposalId: evidence.proposalId,
      proposalSha256: evidence.proposalSha256,
      requesterSubject: evidence.requesterSubject,
      firstApproverSubject: evidence.firstApproverSubject,
      secondApproverSubject: evidence.secondApproverSubject,
      staffSubject: evidence.staffSubject,
      permission: evidence.permission,
      customerSubject: evidence.customerSubject,
      reason: evidence.reason,
      approvalReference: evidence.approvalReference,
      effectiveAt: new Date(evidence.effectiveAt).toISOString(),
      grantExpiresAt: new Date(evidence.expiresAt).toISOString(),
      issuedAt,
      expiresAt: issuedAt + IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS,
    };
    const signatureHex = createHmac("sha256", key)
      .update(canonicalIdFinderGrantCapability(unsigned), "utf8")
      .digest("hex");
    return { ...unsigned, signatureHex };
  } catch {
    return null;
  }
}



/** Stable digest of the immutable persisted grant fields, excluding revoked_at. */
export function createIdFinderPersistedGrantSha256(grant: {
  id: string;
  staffSubject: string;
  organisationId: string;
  permission: string;
  customerSubject: string | null;
  grantedBySubject: string;
  firstApproverSubject: string;
  secondApproverSubject: string;
  reason: string;
  approvalReference: string;
  effectiveAt: string;
  expiresAt: string;
}): string | null {
  if (!grant || !UUID.test(grant.id) ||
      !validText(grant.staffSubject, 160) ||
      !validText(grant.organisationId, 160) ||
      !PERMISSIONS.has(grant.permission) ||
      (grant.customerSubject !== null && !validText(grant.customerSubject, 160)) ||
      !validText(grant.grantedBySubject, 160) ||
      !validText(grant.firstApproverSubject, 160) ||
      !validText(grant.secondApproverSubject, 160) ||
      grant.firstApproverSubject === grant.secondApproverSubject ||
      grant.grantedBySubject === grant.firstApproverSubject ||
      grant.grantedBySubject === grant.secondApproverSubject ||
      grant.staffSubject === grant.grantedBySubject ||
      grant.staffSubject === grant.firstApproverSubject ||
      grant.staffSubject === grant.secondApproverSubject ||
      !validText(grant.reason, 500) ||
      !validText(grant.approvalReference, 160) ||
      !validText(grant.effectiveAt, 40) ||
      !validText(grant.expiresAt, 40)) return null;
  const effectiveAt = new Date(grant.effectiveAt);
  const expiresAt = new Date(grant.expiresAt);
  if (!Number.isFinite(effectiveAt.getTime()) || !Number.isFinite(expiresAt.getTime()) ||
      expiresAt <= effectiveAt) return null;
  const canonical = [
    "arftech-idfinder-persisted-grant-v1",
    grant.id,
    grant.staffSubject,
    grant.organisationId,
    grant.permission,
    grant.customerSubject ?? "",
    grant.grantedBySubject,
    grant.firstApproverSubject,
    grant.secondApproverSubject,
    grant.reason,
    grant.approvalReference,
    effectiveAt.toISOString(),
    expiresAt.toISOString(),
  ].join("\n");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export interface IdFinderApprovedRevocationEvidence {
  grantId: string;
  organisationId: string;
  grantSha256: string;
  staffSubject: string;
  requesterSubject: string;
  firstApproverSubject: string;
  secondApproverSubject: string;
  reason: string;
  approvalReference: string;
  approvalStatus: "approved";
  stageDecisions: readonly [
    { decision: "approved"; decidedBySubject: string },
    { decision: "approved"; decidedBySubject: string },
  ];
}

/** A revocation is a separate action and cannot be replayed as grant.create. */
export interface IdFinderGrantRevocationCapabilityEnvelope {
  version: typeof IDFINDER_GRANT_CAPABILITY_VERSION;
  jti: string;
  action: "grant.revoke";
  grantId: string;
  organisationId: string;
  grantSha256: string;
  staffSubject: string;
  requesterSubject: string;
  firstApproverSubject: string;
  secondApproverSubject: string;
  reason: string;
  approvalReference: string;
  issuedAt: number;
  expiresAt: number;
  signatureHex: string;
}

export function canonicalIdFinderGrantRevocationCapability(
  envelope: Omit<IdFinderGrantRevocationCapabilityEnvelope, "signatureHex">,
): string {
  return [
    IDFINDER_GRANT_CAPABILITY_VERSION,
    envelope.jti,
    envelope.action,
    envelope.grantId,
    envelope.organisationId,
    envelope.grantSha256,
    envelope.staffSubject,
    envelope.requesterSubject,
    envelope.firstApproverSubject,
    envelope.secondApproverSubject,
    envelope.reason,
    envelope.approvalReference,
    String(envelope.issuedAt),
    String(envelope.expiresAt),
  ].join("\n");
}

/**
 * Signs a one-use revocation instruction. The database must independently
 * verify this exact canonical message, bind it to the stored grant digest,
 * consume its JTI and append the revocation event in the same transaction.
 */
export function createIdFinderGrantRevocationCapability(
  evidence: IdFinderApprovedRevocationEvidence,
  hmacKeyBase64Url: string | undefined,
  now = Date.now(),
): IdFinderGrantRevocationCapabilityEnvelope | null {
  if (!evidence || evidence.approvalStatus !== "approved" ||
      !UUID.test(evidence.grantId) ||
      !validText(evidence.organisationId, 160) ||
      !SHA256.test(evidence.grantSha256) ||
      !validText(evidence.staffSubject, 160) ||
      !validText(evidence.requesterSubject, 160) ||
      !validText(evidence.firstApproverSubject, 160) ||
      !validText(evidence.secondApproverSubject, 160) ||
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
      !validText(evidence.reason, 500) ||
      !validText(evidence.approvalReference, 160) ||
      !validText(hmacKeyBase64Url, 128) ||
      !/^[A-Za-z0-9_-]{43}$/.test(hmacKeyBase64Url) ||
      !Number.isSafeInteger(now) || now < 0) return null;

  try {
    const key = Buffer.from(hmacKeyBase64Url, "base64url");
    if (key.length !== 32) return null;
    const issuedAt = Math.floor(now / 1000);
    const unsigned = {
      version: IDFINDER_GRANT_CAPABILITY_VERSION,
      jti: randomUUID(),
      action: "grant.revoke" as const,
      grantId: evidence.grantId,
      organisationId: evidence.organisationId,
      grantSha256: evidence.grantSha256,
      staffSubject: evidence.staffSubject,
      requesterSubject: evidence.requesterSubject,
      firstApproverSubject: evidence.firstApproverSubject,
      secondApproverSubject: evidence.secondApproverSubject,
      reason: evidence.reason,
      approvalReference: evidence.approvalReference,
      issuedAt,
      expiresAt: issuedAt + IDFINDER_GRANT_CAPABILITY_LIFETIME_SECONDS,
    };
    const signatureHex = createHmac("sha256", key)
      .update(canonicalIdFinderGrantRevocationCapability(unsigned), "utf8")
      .digest("hex");
    return { ...unsigned, signatureHex };
  } catch {
    return null;
  }
}
