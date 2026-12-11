import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { capturePaystackWebhookRawBody, isGuestOrderReadyForSettlement, isPaystackChargeForOrder, verifyPaystackWebhookSignature } from "./paystack-security.js";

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
    status: "success", reference: "ARF-123", amount: 126530,
    requested_amount: 125000, fees: 1530, currency: "NGN", customer: { email: "buyer@example.com" },
  };
  const expected = { reference: "ARF-123", amountKobo: 125000, email: "Buyer@example.com" };
  assert.equal(isPaystackChargeForOrder(charge, expected), true);
  assert.equal(isPaystackChargeForOrder({ ...charge, amount: 125000 }, expected), false);
  assert.equal(isPaystackChargeForOrder({ ...charge, requested_amount: 126530 }, expected), false);
  assert.equal(isPaystackChargeForOrder({ ...charge, fees: -1 }, expected), false);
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
  assert.equal(webhookRequest.rawBody, body);

  const ordinaryRequest: { originalUrl: string; rawBody?: Buffer } = {
    originalUrl: "/api/store/guest-checkout",
  };
  capturePaystackWebhookRawBody(ordinaryRequest, body);
  assert.equal(ordinaryRequest.rawBody, undefined);
});

test("settlement requires accepted unexpired delivery and all live stock reservations", () => {
  const now = new Date("2026-12-07T12:00:00.000Z");
  const order = {
    status: "awaiting_payment",
    paymentStatus: "pending",
    stockCommitStatus: "pending",
    deliveryQuoteStatus: "accepted",
    subtotalKobo: 100000,
    deliveryTotalKobo: 5000,
    grandTotalKobo: 105000,
    deliveryQuoteExpiresAt: "2026-12-07T12:10:00.000Z",
  };
  const reservations = [
    { status: "reserved", expiresAt: "2026-12-07T12:05:00.000Z", quantity: 2 },
    { status: "reserved", expiresAt: "2026-12-07T12:06:00.000Z", quantity: 1 },
  ];
  assert.equal(isGuestOrderReadyForSettlement(order, reservations, now), true);
  assert.equal(isGuestOrderReadyForSettlement({ ...order, paymentStatus: "processing" }, reservations, now), true);
  assert.equal(isGuestOrderReadyForSettlement({ ...order, deliveryQuoteStatus: "pending" }, reservations, now), false);
  assert.equal(isGuestOrderReadyForSettlement({ ...order, grandTotalKobo: 105001 }, reservations, now), false);
  assert.equal(isGuestOrderReadyForSettlement({ ...order, deliveryQuoteExpiresAt: "2026-12-07T11:59:59.000Z" }, reservations, now), false);
  assert.equal(isGuestOrderReadyForSettlement({ ...order, deliveryQuoteExpiresAt: "not-a-date" }, reservations, now), false);
  assert.equal(isGuestOrderReadyForSettlement(order, [{ status: "reserved", expiresAt: "2026-12-07T11:59:59.000Z", quantity: 2 }], now), false);
  assert.equal(isGuestOrderReadyForSettlement(order, [{ status: "expired", expiresAt: "2026-12-07T12:05:00.000Z", quantity: 2 }], now), false);
  assert.equal(isGuestOrderReadyForSettlement(order, [], now), false);
});
