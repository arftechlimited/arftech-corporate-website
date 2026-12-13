import assert from "node:assert/strict";
import { test } from "node:test";
import { ResendGuestStoreReceiptSender, type GuestStoreReceipt } from "./receipt-email.js";

const receipt: GuestStoreReceipt = {
  orderId: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
  paymentMethod: "paystack",
  orderNumber: "ARF-20261211-4C0F2B6A",
  recipient: "buyer@example.com",
  customerName: "A Buyer",
  phone: "08000000000",
  deliveryAddress: "1 Example Street",
  deliveryCity: "Zuba",
  deliveryState: "FCT",
  subtotalKobo: 10000,
  deliveryKobo: 0,
  paystackFeeKobo: 153,
  chargedKobo: 10153,
  reference: "arfstore_0123456789abcdef0123456789abcdef",
  paidAt: "2026-12-11T11:44:31.000Z",
  lines: [{ productName: "4tree Efficiency Enhancer", quantity: 1, unitPriceKobo: 10000, lineTotalKobo: 10000 }],
};

test("sends a branded ARFTECH receipt with line items, fee breakdown and idempotency key", async () => {
  let requestUrl = "";
  let requestHeaders = new Headers();
  let requestBody: Record<string, unknown> = {};
  const sender = new ResendGuestStoreReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async (url, init) => {
      requestUrl = String(url);
      requestHeaders = new Headers(init?.headers);
      requestBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: "resend-message-123" }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    });
  const result = await sender.send(receipt);
  assert.equal(result.providerMessageId, "resend-message-123");
  assert.equal(requestUrl, "https://api.resend.com/emails");
  assert.equal(requestHeaders.get("Idempotency-Key"), "arftech-store-receipt-" + receipt.orderId + "-customer");
  assert.equal(requestBody.from, "info@arftech.com.ng");
  assert.deepEqual(requestBody.to, ["buyer@example.com"]);
  assert.match(String(requestBody.subject), /ARF-20261211-4C0F2B6A/);
  assert.match(String(requestBody.text), /Paystack processing fee: ₦1\.53/);
  assert.match(String(requestBody.text), /Total paid: ₦101\.53/);
  assert.match(String(requestBody.text), /4tree Efficiency Enhancer × 1/);
});

test("sends a Wallet payment receipt without a Paystack fee", async () => {
  let requestBody: Record<string, unknown> = {};
  const walletReceipt = {
    ...receipt,
    paymentMethod: "wallet" as const,
    paystackFeeKobo: 0,
    chargedKobo: 10000,
    reference: "arftech-store-wallet:order:key",
  };
  const sender = new ResendGuestStoreReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async (_url, init) => {
      requestBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: "resend-wallet-123" }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    });
  await sender.send(walletReceipt);
  assert.match(String(requestBody.text), /Payment method: ARFTECH Digital Wallet/);
  assert.match(String(requestBody.text), /Total paid: ₦100\.00/);
  assert.doesNotMatch(String(requestBody.text), /Paystack processing fee/);
});

test("rejects receipt totals that do not reconcile with the verified Paystack charge", async () => {
  const sender = new ResendGuestStoreReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async () => { throw new Error("provider_must_not_be_called"); });
  await assert.rejects(() => sender.send({ ...receipt, chargedKobo: 10000 }), /invalid_store_receipt/);
});


test("reports only the Resend HTTP status when the provider rejects a receipt", async () => {
  const sender = new ResendGuestStoreReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async () => new Response(JSON.stringify({ message: "sender not verified" }), {
      status: 403, headers: { "content-type": "application/json" },
    }));
  await assert.rejects(() => sender.send(receipt), /store_receipt_provider_rejected_403/);
});
