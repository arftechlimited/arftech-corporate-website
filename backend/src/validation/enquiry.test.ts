import assert from "node:assert/strict";
import test from "node:test";
import { validateEnquiry } from "./enquiry";

const validInput = {
  fullName: "Ada Example",
  email: "ADA@example.com",
  category: "services",
  subject: "Website development",
  message: "I would like to discuss a new business website.",
  consentToContact: true,
};

test("normalises valid enquiry input", () => {
  const result = validateEnquiry(validInput);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.email, "ada@example.com");
    assert.equal(result.data.fullName, "Ada Example");
  }
});

test("rejects malformed email and missing consent", () => {
  const result = validateEnquiry({
    ...validInput,
    email: "not-an-email",
    consentToContact: false,
  });
  assert.equal(result.valid, false);
  if (!result.valid) {
    assert.ok(result.errors.email);
    assert.ok(result.errors.consentToContact);
  }
});

test("rejects unsupported category and oversized message", () => {
  const result = validateEnquiry({
    ...validInput,
    category: "payments",
    message: "x".repeat(10001),
  });
  assert.equal(result.valid, false);
  if (!result.valid) {
    assert.ok(result.errors.category);
    assert.ok(result.errors.message);
  }
});

test("rejects non-object payloads", () => {
  const result = validateEnquiry(null);
  assert.equal(result.valid, false);
});
