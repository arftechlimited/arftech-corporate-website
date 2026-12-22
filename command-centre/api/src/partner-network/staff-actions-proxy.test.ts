import test from "node:test";
import assert from "node:assert/strict";
import { parsePartnerStaffActionBody } from "./staff-actions-proxy.js";

const territoryId = "11111111-1111-4111-8111-111111111111";
const applicationId = "33333333-3333-4333-8333-333333333333";

test("Partner Network staff proxy accepts only a scoped application read", () => {
  assert.deepEqual(
    parsePartnerStaffActionBody({ action: "application.read", targetTerritoryId: territoryId }),
    { action: "application.read", targetTerritoryId: territoryId },
  );
});

test("Partner Network staff proxy accepts a complete application review", () => {
  assert.deepEqual(
    parsePartnerStaffActionBody({
      action: "application.review",
      targetTerritoryId: territoryId,
      applicationId,
      decision: "approve",
      reason: "Identity verification completed",
    }),
    {
      action: "application.review",
      targetTerritoryId: territoryId,
      applicationId,
      decision: "approve",
      reason: "Identity verification completed",
    },
  );
});

test("Partner Network staff proxy rejects browser-supplied identity and unknown fields", () => {
  assert.equal(parsePartnerStaffActionBody({
    action: "application.read",
    targetTerritoryId: territoryId,
    staffSubject: "forged-subject",
  }), null);
});

test("Partner Network staff proxy rejects malformed territory, decision and review reason", () => {
  assert.equal(parsePartnerStaffActionBody({ action: "application.read", targetTerritoryId: "not-a-uuid" }), null);
  assert.equal(parsePartnerStaffActionBody({
    action: "application.review",
    targetTerritoryId: territoryId,
    applicationId,
    decision: "activate",
    reason: "not allowed",
  }), null);
  assert.equal(parsePartnerStaffActionBody({
    action: "application.review",
    targetTerritoryId: territoryId,
    applicationId,
    decision: "reject",
    reason: "short",
  }), null);
});
