import assert from "node:assert/strict";
import { test } from "node:test";
import { ResendDigitalServiceReceiptSender, type DigitalServiceReceipt } from "./digital-service-receipt-email.js";

const receipt: DigitalServiceReceipt = {
  serviceOrderId: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
  serviceType: "data",
  receiptType: "customer",
  recipient: "buyer@example.com",
  customerName: "A Buyer",
  serviceName: "1GB Weekly",
  network: "MTN",
  phone: "07039305835",
  amountKobo: 10500,
  reference: "arewa-ref-123",
  paidAt: "2026-12-17T10:00:00.000Z",
};

test("sends branded ArfDigital Service receipt with a stable idempotency key", async () => {
  let requestUrl = "";
  let requestHeaders = new Headers();
  let requestBody: Record<string, unknown> = {};
  const sender = new ResendDigitalServiceReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async (url, init) => {
      requestUrl = String(url);
      requestHeaders = new Headers(init?.headers);
      requestBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: "resend-digital-123" }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    });
  const result = await sender.send(receipt);
  assert.equal(result.providerMessageId, "resend-digital-123");
  assert.equal(requestUrl, "https://api.resend.com/emails");
  assert.equal(requestHeaders.get("Idempotency-Key"),
    "arftech-digital-receipt-data-" + receipt.serviceOrderId + "-customer");
  assert.deepEqual(requestBody.to, ["buyer@example.com"]);
  assert.match(String(requestBody.subject), /1GB Weekly/);
  assert.match(String(requestBody.text), /Amount paid: ₦105\.00/);
  assert.match(String(requestBody.text), /Status: PAID/);
  assert.match(String(requestBody.html), /ArfDigital Service/);
});

test("supports SME Data and Airtime receipt labels", async () => {
  const sent: string[] = [];
  const sender = new ResendDigitalServiceReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async (_url, init) => {
      sent.push(String(JSON.parse(String(init?.body)).text));
      return new Response(JSON.stringify({ id: "resend-" + sent.length }), { status: 200 });
    });
  await sender.send({ ...receipt, serviceType: "sme_data", serviceName: "SME 2GB" });
  await sender.send({ ...receipt, serviceType: "airtime", serviceName: "Airtime top-up" });
  assert.match(sent[0] ?? '', /Type: sme_data/);
  assert.match(sent[1] ?? '', /Type: airtime/);
});

test("rejects invalid phone, amount, and service type before contacting Resend", async () => {
  let calls = 0;
  const sender = new ResendDigitalServiceReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async () => { calls++; throw new Error("provider_must_not_be_called"); });
  await assert.rejects(() => sender.send({ ...receipt, phone: "BVN-123" }), /invalid_digital_service_receipt/);
  await assert.rejects(() => sender.send({ ...receipt, amountKobo: 0 }), /invalid_digital_service_receipt/);
  await assert.rejects(() => sender.send({ ...receipt, serviceType: "identity" as "data" }), /invalid_digital_service_receipt/);
  assert.equal(calls, 0);
});

test("reports only the Resend status when provider rejects a digital receipt", async () => {
  const sender = new ResendDigitalServiceReceiptSender("re_test_" + "x".repeat(30), "info@arftech.com.ng",
    async () => new Response("rejected", { status: 403 }));
  await assert.rejects(() => sender.send(receipt), /digital_receipt_provider_rejected_403/);
});
