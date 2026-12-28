import { createHash } from "node:crypto";

export interface IdFinderGrantPayload {
  staffSubject: string;
  permission: "idfinder.policy.read" | "idfinder.workflow_metadata.read" | "idfinder.consent_support.read";
  customerSubject?: string | null;
  reason: string;
  approvalReference: string;
  effectiveAt: string;
  expiresAt: string;
}

/** Keep byte-for-byte parity with Platform API's canonical grant digest. */
export function createIdFinderGrantPayloadSha256(input: {
  proposalId: string;
  organisationId: string;
  grant: IdFinderGrantPayload;
}): string {
  const effectiveAt = new Date(input.grant.effectiveAt);
  const expiresAt = new Date(input.grant.expiresAt);
  if (!Number.isFinite(effectiveAt.getTime()) || !Number.isFinite(expiresAt.getTime())) {
    throw new Error("idfinder_grant_period_invalid");
  }
  const canonicalGrant = {
    version: 1,
    proposalId: input.proposalId,
    organisationId: input.organisationId,
    staffSubject: input.grant.staffSubject,
    permission: input.grant.permission,
    customerSubject: input.grant.customerSubject ?? null,
    reason: input.grant.reason,
    approvalReference: input.grant.approvalReference,
    effectiveAt: effectiveAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
  return createHash("sha256").update(JSON.stringify(canonicalGrant), "utf8").digest("hex");
}
