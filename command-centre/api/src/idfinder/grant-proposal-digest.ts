import { createHash } from "node:crypto";

export interface IdFinderGrantProposal {
  staffSubject: string;
  permission: string;
  customerSubject?: string | null;
  reason: string;
  approvalReference: string;
  effectiveAt: string;
  expiresAt: string;
}

const ALLOWED_PERMISSIONS = new Set([
  "idfinder.policy.read",
  "idfinder.workflow_metadata.read",
  "idfinder.consent_support.read",
  "idfinder.reconciliation_queue.read",
  "idfinder.reconciliation_evidence.record",
  "idfinder.reconciliation_evidence.review",
]);
const MAX_GRANT_MS = 30 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 &&
    value.length <= max && value.trim() === value;
}

/**
 * Canonical digest contract shared with Platform API's grant-admin verifier.
 * Keep field names, order, null normalization and timestamp serialization in
 * lockstep with createIdFinderGrantPayloadSha256() in the Platform API.
 */
export function createIdFinderGrantProposalSha256(input: {
  proposalId: string;
  organisationId: string;
  grant: IdFinderGrantProposal;
}): string {
  const { proposalId, organisationId, grant } = input;
  if (!UUID.test(proposalId) || !validText(organisationId, 160) ||
      !grant || typeof grant !== "object" || Array.isArray(grant)) {
    throw new Error("idfinder_grant_proposal_identity_invalid");
  }
  const allowedKeys = new Set([
    "staffSubject", "permission", "customerSubject", "reason",
    "approvalReference", "effectiveAt", "expiresAt",
  ]);
  if (Object.keys(grant).some((key) => !allowedKeys.has(key)) ||
      !validText(grant.staffSubject, 160) ||
      !validText(grant.permission, 100) || !ALLOWED_PERMISSIONS.has(grant.permission) ||
      !validText(grant.reason, 500) ||
      !validText(grant.approvalReference, 160) ||
      !validText(grant.effectiveAt, 40) || !validText(grant.expiresAt, 40)) {
    throw new Error("idfinder_grant_proposal_fields_invalid");
  }
  const customerSubject = grant.customerSubject ?? null;
  if (customerSubject !== null && !validText(customerSubject, 160)) {
    throw new Error("idfinder_grant_customer_scope_invalid");
  }
  if (grant.permission === "idfinder.policy.read" ? customerSubject !== null : customerSubject === null) {
    throw new Error("idfinder_grant_customer_scope_invalid");
  }
  const effectiveAt = new Date(grant.effectiveAt);
  const expiresAt = new Date(grant.expiresAt);
  if (!Number.isFinite(effectiveAt.getTime()) || !Number.isFinite(expiresAt.getTime()) ||
      expiresAt <= effectiveAt || expiresAt.getTime() - effectiveAt.getTime() > MAX_GRANT_MS) {
    throw new Error("idfinder_grant_period_invalid");
  }
  const canonicalGrant = {
    version: 1,
    proposalId,
    organisationId,
    staffSubject: grant.staffSubject,
    permission: grant.permission,
    customerSubject,
    reason: grant.reason,
    approvalReference: grant.approvalReference,
    effectiveAt: effectiveAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
  return createHash("sha256").update(JSON.stringify(canonicalGrant), "utf8").digest("hex");
}
