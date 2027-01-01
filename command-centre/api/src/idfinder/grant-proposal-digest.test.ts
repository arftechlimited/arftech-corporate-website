import test from "node:test";
import assert from "node:assert/strict";
import { createIdFinderGrantProposalSha256 } from "./grant-proposal-digest.js";

const base = {
  proposalId: "123e4567-e89b-42d3-a456-426614174099",
  organisationId: "arftech-org-01",
  grant: {
    staffSubject: "staff-subject-01",
    permission: "idfinder.policy.read",
    customerSubject: null,
    reason: "Review ID Finder policy configuration",
    approvalReference: "ARF-IDF-2027-001",
    effectiveAt: "2027-01-01T00:00:00Z",
    expiresAt: "2027-01-08T00:00:00Z",
  },
};

test("canonical ID Finder proposal digest is deterministic", () => {
  const first = createIdFinderGrantProposalSha256(base);
  const second = createIdFinderGrantProposalSha256({
    ...base,
    grant: { ...base.grant },
  });
  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{64}$/);
});

test("canonical digest changes when any authorization field changes", () => {
  const original = createIdFinderGrantProposalSha256(base);
  const changed = createIdFinderGrantProposalSha256({
    ...base,
    grant: { ...base.grant, reason: "Different reason" },
  });
  assert.notEqual(original, changed);
});

test("canonical digest normalizes equivalent timestamps to UTC ISO form", () => {
  const first = createIdFinderGrantProposalSha256(base);
  const second = createIdFinderGrantProposalSha256({
    ...base,
    grant: {
      ...base.grant,
      effectiveAt: "2027-01-01T01:00:00+01:00",
      expiresAt: "2027-01-08T01:00:00+01:00",
    },
  });
  assert.equal(first, second);
});

test("customer-scoped permissions reject a missing customer subject", () => {
  assert.throws(() => createIdFinderGrantProposalSha256({
    ...base,
    grant: { ...base.grant, permission: "idfinder.reconciliation_queue.read" },
  }), /idfinder_grant_customer_scope_invalid/);
});

test("unknown grant fields are rejected rather than silently omitted", () => {
  assert.throws(() => createIdFinderGrantProposalSha256({
    ...base,
    grant: { ...base.grant, extraAuthority: true } as typeof base.grant,
  }), /idfinder_grant_proposal_fields_invalid/);
});

test("grant duration over 30 days is rejected", () => {
  assert.throws(() => createIdFinderGrantProposalSha256({
    ...base,
    grant: { ...base.grant, expiresAt: "2027-02-02T00:00:00Z" },
  }), /idfinder_grant_period_invalid/);
});
