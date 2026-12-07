import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { createGuestStoreCheckoutRouter } from "./routes.js";

async function withServer(
  database: Parameters<typeof createGuestStoreCheckoutRouter>[0],
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.use("/api/store", createGuestStoreCheckoutRouter(database));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
    await once(server, "close");
  }
}

const validToken = "A".repeat(43);
const validBody = {
  paymentMethod: "paystack",
  idempotencyKey: "2c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
  items: [{ productId: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", quantity: 1 }],
  customer: { fullName: "Test Customer", phone: "08000000000", email: "test@example.com" },
  fulfilment: { method: "delivery", address: "1 Test Street", city: "Zuba", state: "FCT" },
};

test("guest checkout rejects a missing or malformed capability token before database access", async () => {
  let touched = false;
  const database = {
    query: async () => { touched = true; return { rows: [] }; },
    transaction: async () => { touched = true; throw new Error("should_not_run"); },
  };
  await withServer(database, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(validBody),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_guest_checkout_request" });
  });
  assert.equal(touched, false);
});

test("guest checkout fails closed when the database is not configured", async () => {
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify(validBody),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "guest_checkout_database_unavailable" });
    assert.equal(response.headers.get("cache-control"), "no-store");
  });
});

test("guest delivery quote requires its capability token and configured rate", async () => {
  await withServer(undefined, async baseUrl => {
    const path = `${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`;
    const invalid = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ serviceLevel: "normal" }) });
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { error: "invalid_delivery_quote_request" });

    const unavailable = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "normal" }),
    });
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { error: "guest_checkout_database_unavailable" });

    const initialize = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/paystack/initialize`, { method: "POST" });
    assert.equal(initialize.status, 503);
    assert.deepEqual(await initialize.json(), { error: "paystack_not_configured_on_cloudflare" });

    const verify = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/paystack/verify`, { method: "POST" });
    assert.equal(verify.status, 503);
    assert.deepEqual(await verify.json(), { error: "paystack_not_configured_on_cloudflare" });
  });
});

test("Fast guest delivery cannot silently fall back to a Normal rate", async () => {
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "fast" }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "delivery_rates_unavailable" });
  });
});
