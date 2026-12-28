import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createIdFinderGrantPayloadSha256 } from "./idfinder-grant-payload-digest.js";

describe("createIdFinderGrantPayloadSha256", () => {
  it("matches the Platform API canonical JSON property order and ISO timestamps", () => {
    const input = {
      proposalId: "a4c21b4a-58d4-4a91-a1c4-84e31aaf0f10",
      organisationId: "0e0c5e52-34c0-4a76-9d4a-c2e2d7cbf2a1",
      grant: {
        staffSubject: "staff-1",
        permission: "idfinder.workflow_metadata.read" as const,
        customerSubject: "customer-1",
        reason: "Approved internal workflow support",
        approvalReference: "ARF-IDF-2026-001",
        effectiveAt: "2026-12-28T08:00:00+01:00",
        expiresAt: "2027-01-10T08:00:00+01:00",
      },
    };
    const canonical = {
      version: 1,
      proposalId: input.proposalId,
      organisationId: input.organisationId,
      staffSubject: input.grant.staffSubject,
      permission: input.grant.permission,
      customerSubject: input.grant.customerSubject,
      reason: input.grant.reason,
      approvalReference: input.grant.approvalReference,
      effectiveAt: new Date(input.grant.effectiveAt).toISOString(),
      expiresAt: new Date(input.grant.expiresAt).toISOString(),
    };
    const expected = createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
    expect(createIdFinderGrantPayloadSha256(input)).toBe(expected);
  });

  it("normalizes an absent customer scope to null", () => {
    const base = {
      proposalId: "a4c21b4a-58d4-4a91-a1c4-84e31aaf0f10",
      organisationId: "0e0c5e52-34c0-4a76-9d4a-c2e2d7cbf2a1",
      grant: {
        staffSubject: "staff-1",
        permission: "idfinder.policy.read" as const,
        reason: "Policy review",
        approvalReference: "ARF-IDF-2026-002",
        effectiveAt: "2026-12-28T08:00:00.000Z",
        expiresAt: "2027-01-10T08:00:00.000Z",
      },
    };
    expect(createIdFinderGrantPayloadSha256(base)).toBe(createIdFinderGrantPayloadSha256({
      ...base, grant: { ...base.grant, customerSubject: null },
    }));
  });

  it("rejects invalid timestamps", () => {
    expect(() => createIdFinderGrantPayloadSha256({
      proposalId: "a4c21b4a-58d4-4a91-a1c4-84e31aaf0f10",
      organisationId: "0e0c5e52-34c0-4a76-9d4a-c2e2d7cbf2a1",
      grant: {
        staffSubject: "staff-1",
        permission: "idfinder.policy.read",
        reason: "Policy review",
        approvalReference: "ARF-IDF-2026-003",
        effectiveAt: "not-a-date",
        expiresAt: "2027-01-10T08:00:00.000Z",
      },
    })).toThrow("idfinder_grant_period_invalid");
  });
});
