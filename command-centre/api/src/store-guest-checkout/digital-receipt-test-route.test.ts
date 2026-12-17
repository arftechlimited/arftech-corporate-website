import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { createGuestStoreCheckoutRouter } from "./routes.js";

async function withServer(
  sender: Parameters<typeof createGuestStoreCheckoutRouter>[3],
  secret: string,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "10kb" }));
  app.use("/api/store", createGuestStoreCheckoutRouter(undefined, undefined, secret, sender));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}

test("test-only digital receipt is authenticated, fixed to the company inbox and creates no order", async () => {
  const sent: unknown[] = [];
  const sender = { send: async (receipt: unknown) => { sent.push(receipt); return { providerMessageId: "resend-test-123" }; } };
  const secret = "s".repeat(40);
  await withServer(sender as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[3], secret, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/internal/test-digital-receipt`, {
      method: "POST",
      headers: { "x-arftech-store-operations-secret": secret },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "sent", testOnly: true, recipient: "info@arftech.com.ng", providerMessageId: "resend-test-123",
    });
  });
  assert.equal(sent.length, 1);
  const receipt = sent[0] as Record<string, unknown>;
  assert.equal(receipt.recipient, "info@arftech.com.ng");
  assert.equal(receipt.receiptType, "company");
  assert.equal(receipt.testOnly, true);
  assert.equal(receipt.reference, "ARFTECH-RECEIPT-TEST-NO-PURCHASE");
  assert.equal(receipt.serviceOrderId, "00000000-0000-4000-8000-000000000024");
});

test("test-only digital receipt rejects missing authorization and caller-supplied payloads", async () => {
  let sends = 0;
  const sender = { send: async () => { sends += 1; return { providerMessageId: "must-not-send" }; } };
  const secret = "s".repeat(40);
  await withServer(sender as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[3], secret, async baseUrl => {
    const unauthorized = await fetch(`${baseUrl}/api/store/internal/test-digital-receipt`, { method: "POST" });
    assert.equal(unauthorized.status, 401);
    const payload = await fetch(`${baseUrl}/api/store/internal/test-digital-receipt`, {
      method: "POST",
      headers: { "x-arftech-store-operations-secret": secret, "content-type": "application/json" },
      body: JSON.stringify({ recipient: "attacker@example.com" }),
    });
    assert.equal(payload.status, 400);
    assert.deepEqual(await payload.json(), { error: "test_receipt_does_not_accept_payload" });
  });
  assert.equal(sends, 0);
});
