import test from "node:test";
import assert from "node:assert/strict";
import { CreateEnquirySchema, UpdateEnquirySchema, EnquiryListSchema } from "./contracts.js";

test("CRM enquiry validates references and contact details", () => {
  assert.equal(CreateEnquirySchema.safeParse({
    referenceCode: "CRM-2026-001",
    contactName: "Example Client",
    contactEmail: "client@example.com",
    subject: "Enterprise platform enquiry",
  }).success, true);
  assert.equal(CreateEnquirySchema.safeParse({
    referenceCode: "bad ref",
    contactName: "A",
    contactEmail: "not-an-email",
    subject: "x",
  }).success, false);
});

test("CRM update requires a meaningful supported change", () => {
  assert.equal(UpdateEnquirySchema.safeParse({}).success, false);
  assert.equal(UpdateEnquirySchema.safeParse({ status: "proposal" }).success, true);
  assert.equal(UpdateEnquirySchema.safeParse({ status: "in_progress" }).success, false);
});

test("CRM list validates provider data", () => {
  assert.equal(EnquiryListSchema.safeParse([]).success, true);
  assert.equal(EnquiryListSchema.safeParse([{ id: "invalid" }]).success, false);
});
