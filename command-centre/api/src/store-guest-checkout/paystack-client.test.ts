import assert from "node:assert/strict";
import { test } from "node:test";
import { initializePaystackTransaction, verifyPaystackTransaction, type PaystackFetch } from "./paystack-client.js";

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("initializes a server-calculated NGN transaction and validates Paystack redirect host", async () => {
  let requestBody: Record<string, unknown> | undefined;
  let authorization = "";
  const fetcher: PaystackFetch = async (_url, init) => {
    authorization = new Headers(init?.headers).get("authorization") || "";
    requestBody = JSON.parse(String(init?.body));
    return response({ status: true, data: {
      authorization_url: "https://checkout.paystack.com/abc123",
      access_code: "abc123", reference: "ARF-ORDER-123",
    } });
  };
  const result = await initializePaystackTransaction({
    secretKey: "sk_test_" + "x".repeat(40),
    email: "BUYER@example.com",
    amountKobo: 105000,
    reference: "ARF-ORDER-123",
    callbackUrl: "https://arftech.com.ng/store.html?store_order=4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
    fetcher,
  });
  assert.equal(result.reference, "ARF-ORDER-123");
  assert.equal(authorization, "Bearer " + "sk_test_" + "x".repeat(40));
  assert.deepEqual(requestBody, {
    email: "buyer@example.com", amount: 105000, currency: "NGN",
    reference: "ARF-ORDER-123", callback_url: "https://arftech.com.ng/store.html?store_order=4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
  });
});

test("refuses invalid callback origins and malformed initialization responses", async () => {
  await assert.rejects(() => initializePaystackTransaction({
    secretKey: "sk_test_" + "x".repeat(40), email: "buyer@example.com",
    amountKobo: 100, reference: "ARF-1",
    callbackUrl: "https://attacker.example/callback",
    fetcher: async () => { throw new Error("must_not_call_provider"); },
  }), /invalid_paystack_callback_url/);
  await assert.rejects(() => initializePaystackTransaction({
    secretKey: "sk_test_" + "x".repeat(40), email: "buyer@example.com",
    amountKobo: 100, reference: "ARF-1",
    callbackUrl: "https://arftech.com.ng/callback",
    fetcher: async () => response({ status: true, data: {
      authorization_url: "https://attacker.example/checkout",
      access_code: "x", reference: "ARF-1",
    } }),
  }), /paystack_invalid_authorization_url/);
});

test("verifies a transaction server-side and returns only a matching reference response", async () => {
  let requestedUrl = "";
  let authorization = "";
  const result = await verifyPaystackTransaction({
    secretKey: "sk_live_" + "y".repeat(40),
    reference: "ARF-ORDER-123",
    fetcher: async (url, init) => {
      requestedUrl = String(url);
      authorization = new Headers(init?.headers).get("authorization") || "";
      return response({ status: true, data: {
        status: "success", reference: "ARF-ORDER-123", amount: 106530,
        requested_amount: 105000, fees: 1530, currency: "NGN", customer: { email: "buyer@example.com" },
      } });
    },
  });
  assert.equal(requestedUrl, "https://api.paystack.co/transaction/verify/ARF-ORDER-123");
  assert.equal(authorization, "Bearer sk_live_" + "y".repeat(40));
  assert.equal(result.amount, 106530);
  assert.equal(result.requested_amount, 105000);
  assert.equal(result.fees, 1530);
});

test("rejects invalid references, provider errors, and reference substitution", async () => {
  await assert.rejects(() => verifyPaystackTransaction({
    secretKey: "sk_live_" + "y".repeat(40), reference: "../other",
    fetcher: async () => { throw new Error("must_not_call_provider"); },
  }), /invalid_paystack_reference/);
  await assert.rejects(() => verifyPaystackTransaction({
    secretKey: "sk_live_" + "y".repeat(40), reference: "ARF-1",
    fetcher: async () => response({ status: false, message: "bad" }, 400),
  }), /paystack_request_failed/);
  await assert.rejects(() => verifyPaystackTransaction({
    secretKey: "sk_live_" + "y".repeat(40), reference: "ARF-1",
    fetcher: async () => response({ status: true, data: {
      status: "success", reference: "OTHER", amount: 100, requested_amount: 100, fees: 0, currency: "NGN",
    } }),
  }), /paystack_invalid_verification_result/);
});
