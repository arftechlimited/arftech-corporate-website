import test from "node:test";
import assert from "node:assert/strict";
import { CreateApprovalSchema, DecideApprovalSchema, ApprovalListSchema } from "./contracts.js";

test("approval request requires bounded, meaningful resource details", () => {
  assert.equal(CreateApprovalSchema.safeParse({
    approvalType: "purchase",
    resourceType: "purchase_request",
    resourceId: "PR-2026-001",
    summary: "Approval for network equipment procurement",
  }).success, true);
  assert.equal(CreateApprovalSchema.safeParse({
    approvalType: "x",
    resourceType: "purchase",
    resourceId: "",
    summary: "x",
  }).success, false);
});

test("approval decisions require an explicit decision and reason", () => {
  assert.equal(DecideApprovalSchema.safeParse({ decision: "approved", note: "Within approved budget" }).success, true);
  assert.equal(DecideApprovalSchema.safeParse({ decision: "rejected", note: "" }).success, false);
  assert.equal(DecideApprovalSchema.safeParse({ decision: "pending", note: "Wait" }).success, false);
});

test("approval list rejects malformed provider output", () => {
  assert.equal(ApprovalListSchema.safeParse([]).success, true);
  assert.equal(ApprovalListSchema.safeParse([{ id: "bad" }]).success, false);
});

test("financial approval requests require paired exact-decimal amount and currency", () => {
  const base = { approvalType: "purchase", resourceType: "purchase_request", resourceId: "PR-10", summary: "Equipment purchase" };
  assert.equal(CreateApprovalSchema.safeParse({ ...base, amount: "250000.00", currency: "NGN" }).success, true);
  assert.equal(CreateApprovalSchema.safeParse({ ...base, amount: "250000.00" }).success, false);
  assert.equal(CreateApprovalSchema.safeParse({ ...base, amount: 250000, currency: "NGN" }).success, false);
  assert.equal(CreateApprovalSchema.safeParse({ ...base, amount: "0.00", currency: "NGN" }).success, false);
  assert.equal(CreateApprovalSchema.safeParse({ ...base, amount: "250000.00", currency: "naira" }).success, false);
});

test("financial authority tiers require strictly increasing exact-decimal ceilings", async () => {
  const { ApprovalPolicyInputSchema } = await import("./contracts.js");
  const base = { approvalType: "purchase", approverRoles: ["finance", "executive"], escalationHours: 24, active: true };
  assert.equal(ApprovalPolicyInputSchema.safeParse({ ...base, financialTiers: { currency: "NGN", tiers: [
    { maxAmount: "100000.00", requiredRoles: ["finance"] },
    { maxAmount: "1000000.00", requiredRoles: ["executive"] },
  ] } }).success, true);
  assert.equal(ApprovalPolicyInputSchema.safeParse({ ...base, financialTiers: { currency: "NGN", tiers: [
    { maxAmount: "1000000.00", requiredRoles: ["finance"] },
    { maxAmount: "100000.00", requiredRoles: ["executive"] },
  ] } }).success, false);
  assert.equal(ApprovalPolicyInputSchema.safeParse({ ...base, financialTiers: { currency: "NGN", tiers: [
    { maxAmount: "100000.001", requiredRoles: ["finance"] },
  ] } }).success, false);
});

test("financial tier roles must be included in category approver authority", async () => {
  const { ApprovalPolicyInputSchema } = await import("./contracts.js");
  const base = { approvalType: "purchase", approverRoles: ["finance"], escalationHours: 24, active: true };
  assert.equal(ApprovalPolicyInputSchema.safeParse({ ...base, financialTiers: { currency: "NGN", tiers: [
    { maxAmount: "100000.00", requiredRoles: ["executive"] },
  ] } }).success, false);
  assert.equal(ApprovalPolicyInputSchema.safeParse({ ...base, financialLimit: { currency: "NGN", maxAmount: "100000.00", requiredRoles: ["finance"] }, financialTiers: { currency: "NGN", tiers: [
    { maxAmount: "100000.00", requiredRoles: ["finance"] },
  ] } }).success, false);
});
