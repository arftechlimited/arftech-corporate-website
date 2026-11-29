import test from "node:test";
import assert from "node:assert/strict";
import {
  MoneyAmountSchema, CreateSupplierSchema, CreatePurchaseRequisitionSchema, CreateBudgetSchema,
} from "./contracts.js";

test("money values require exact decimal strings and reject floating point input", () => {
  assert.equal(MoneyAmountSchema.safeParse("125000.00").success, true);
  assert.equal(MoneyAmountSchema.safeParse("125000").success, false);
  assert.equal(MoneyAmountSchema.safeParse(125000).success, false);
  assert.equal(MoneyAmountSchema.safeParse("-1.00").success, false);
  assert.equal(MoneyAmountSchema.safeParse("1.999").success, false);
});

test("supplier input validates optional contact details", () => {
  assert.equal(CreateSupplierSchema.safeParse({ name: "Trusted Systems Ltd" }).success, true);
  assert.equal(CreateSupplierSchema.safeParse({ name: "A", email: "not-an-email" }).success, false);
});

test("purchase requisitions require justification, valid division and decimal amount", () => {
  assert.equal(CreatePurchaseRequisitionSchema.safeParse({
    referenceCode: "ARF-PR-001",
    divisionId: "software-engineering-digital-platforms",
    title: "Workstation equipment",
    justification: "Required for the engineering delivery team.",
    amount: "250000.00",
    currency: "NGN",
  }).success, true);
  assert.equal(CreatePurchaseRequisitionSchema.safeParse({
    referenceCode: "bad ref", divisionId: "x", title: "x",
    justification: "short", amount: "250000", currency: "NGN",
  }).success, false);
});

test("budget allocation requires bounded fiscal year and currency", () => {
  assert.equal(CreateBudgetSchema.safeParse({
    divisionId: "cloud-enterprise-technology",
    fiscalYear: 2027,
    currency: "NGN",
    allocatedAmount: "10000000.00",
  }).success, true);
  assert.equal(CreateBudgetSchema.safeParse({
    divisionId: "cloud-enterprise-technology",
    fiscalYear: 3000,
    currency: "naira",
    allocatedAmount: "10000000.00",
  }).success, false);
});
