import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { capturePaystackWebhookRawBody, isPaystackChargeForOrder, verifyPaystackWebhookSignature } from "./paystack-security.js";

const secret = "unit-test-only-secret";
const raw = Buffer.from('{"event":"charge.success","data":{"reference":"ARF-123"}}');
const signature = createHmac("sha512", secret).update(raw).digest("hex");

test("accepts a valid Paystack HMAC-SHA512 signature over the exact raw body", () => {
  assert.equal(verifyPaystackWebhookSignature(raw, signature, secret), true);
});

test("rejects modified body, malformed signature and missing secret", () => {
  assert.equal(verifyPaystackWebhookSignature(Buffer.from(raw.toString() + " "), signature, secret), false);
  assert.equal(verifyPaystackWebhookSignature(raw, "not-a-signature", secret), false);
  assert.equal(verifyPaystackWebhookSignature(raw, signature, undefined), false);
});

test("accepts only successful NGN charge matching exact reference, amount and email", () => {
  const charge = {
    status: "success", reference: "ARF-123", amount: 125000,
    currency: "NGN", customer: { email: "buyer@example.com" },
  };
  const expected = { reference: "ARF-123", amountKobo: 125000, email: "Buyer@example.com" };
  assert.equal(isPaystackChargeForOrder(charge, expected), true);
  assert.equal(isPaystackChargeForOrder({ ...charge, amount: 124999 }, expected), false);
  assert.equal(isPaystackChargeForOrder({ ...charge, reference: "OTHER" }, expected), false);
  assert.equal(isPaystackChargeForOrder({ ...charge, currency: "USD" }, expected), false);
  assert.equal(isPaystackChargeForOrder({ ...charge, customer: { email: "attacker@example.com" } }, expected), false);
  assert.equal(isPaystackChargeForOrder({ ...charge, status: "failed" }, expected), false);
});

test("captures exact raw bytes only for the dedicated Paystack webhook route", () => {
  const body = Buffer.from('{"event":"charge.success"}');
  const webhookRequest: { originalUrl: string; rawBody?: Buffer } = {
    originalUrl: "/api/store/paystack/webhook?delivery=1",
  };
  capturePaystackWebhookRawBody(webhookRequest, body);
  assert.deepEqual(webhookRequest.rawBody, body);
  assert.notEqual(webhookRequest.rawBody, body);

  const ordinaryRequest: { originalUrl: string; rawBody?: Buffer } = {
    originalUrl: "/api/store/guest-checkout",
  };
  capturePaystackWebhookRawBody(ordinaryRequest, body);
  assert.equal(ordinaryRequest.rawBody, undefined);
});
