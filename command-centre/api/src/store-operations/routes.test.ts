import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createStoreOperationsRouter } from "./routes.js";

const secret = "s".repeat(48);
const base = "https://api.arftech.com.ng";

async function withServer(role: string, run: (url: string) => Promise<void>, config = { apiBaseUrl: base, secret }) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.principal = { subject: "staff-subject-1", roles: [role], organisationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", divisionIds: [] } as never;
    next();
  });
  app.use("/api", createStoreOperationsRouter(config));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}

test("Store order operations are hidden from unauthorized roles", async () => {
  await withServer("finance", async url => {
    const response = await fetch(url + "/api/store/orders");
    assert.equal(response.status, 403);
  });
});

test("Store order register proxies only to the configured HTTPS Platform API", async () => {
  const original = globalThis.fetch;
  let requestedUrl = "";
  let requestedHeaders: Headers | undefined;
  globalThis.fetch = (async (input, init) => {
    if (String(input).startsWith(base)) {
      requestedUrl = String(input);
      requestedHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ orders: [] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return original(input, init);
  }) as typeof fetch;
  try {
    await withServer("staff", async url => {
      const response = await fetch(url + "/api/store/orders");
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { orders: [] });
    });
    assert.equal(requestedUrl, base + "/api/internal/store/orders");
    assert.equal(requestedHeaders?.get("x-arftech-store-operations-secret"), secret);
  } finally { globalThis.fetch = original; }
});

test("delivery quote proxy validates kobo and records the authenticated staff actor", async () => {
  const original = globalThis.fetch;
  let requestedBody: unknown;
  let requestedHeaders: Headers | undefined;
  globalThis.fetch = (async (input, init) => {
    if (String(input).startsWith(base)) {
      requestedHeaders = new Headers(init?.headers);
      requestedBody = JSON.parse(String(init?.body || "{}"));
      return new Response(JSON.stringify({ order: { id: "9b9b9b9b-1111-4111-8111-111111111111" } }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    return original(input, init);
  }) as typeof fetch;
  try {
    await withServer("super_admin", async url => {
      const response = await fetch(url + "/api/store/orders/9b9b9b9b-1111-4111-8111-111111111111/delivery-quote", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountKobo: 2500, provider: "ARFTECH Logistics", service: "Standard", eta: "2 days", etaVerified: true, etaEvidence: "Carrier quote ref 123456" }),
      });
      assert.equal(response.status, 200);
    });
    assert.deepEqual(requestedBody, { amountKobo: 2500, provider: "ARFTECH Logistics", service: "Standard", eta: "2 days", etaVerified: true, etaEvidence: "Carrier quote ref 123456" });
    assert.equal(requestedHeaders?.get("x-arftech-store-operations-actor"), "staff-subject-1");
    assert.equal(requestedHeaders?.get("x-arftech-store-operations-secret"), secret);
  } finally { globalThis.fetch = original; }
});

test("invalid delivery fee is rejected before calling the Platform API", async () => {
  let called = false;
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => { if (String(input).startsWith(base)) { called = true; return new Response("{}", { status: 200 }); } return original(input, init); }) as typeof fetch;
  try {
    await withServer("super_admin", async url => {
      const response = await fetch(url + "/api/store/orders/9b9b9b9b-1111-4111-8111-111111111111/delivery-quote", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountKobo: 0, provider: "Partner", service: "Standard", eta: "Tomorrow" }),
      });
      assert.equal(response.status, 400);
    });
    assert.equal(called, false);
  } finally { globalThis.fetch = original; }
});


test("only super-admins and executives can request paid-order stock reconciliation", async () => {
  const original = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = (async (input, init) => {
    if (String(input).startsWith(base)) {
      requestedUrl = String(input);
      assert.equal(init?.method, "POST");
      assert.deepEqual(JSON.parse(String(init?.body || "{}")), { orderId: "9b9b9b9b-1111-4111-8111-111111111111" });
      return new Response(JSON.stringify({ status: "committed" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return original(input, init);
  }) as typeof fetch;
  try {
    await withServer("staff", async url => {
      const denied = await fetch(url + "/api/store/orders/9b9b9b9b-1111-4111-8111-111111111111/reconcile-stock", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(denied.status, 403);
    });
    assert.equal(requestedUrl, "");
    await withServer("super_admin", async url => {
      const allowed = await fetch(url + "/api/store/orders/9b9b9b9b-1111-4111-8111-111111111111/reconcile-stock", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(allowed.status, 200);
      assert.deepEqual(await allowed.json(), { status: "committed" });
    });
    assert.equal(requestedUrl, base + "/api/internal/store/orders/9b9b9b9b-1111-4111-8111-111111111111/reconcile-stock");
  } finally { globalThis.fetch = original; }
});

test("delivery quote cannot claim a verified ETA without carrier evidence", async () => {
  let called = false;
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    if (String(input).startsWith(base)) { called = true; return new Response("{}", { status: 200 }); }
    return original(input, init);
  }) as typeof fetch;
  try {
    await withServer("super_admin", async url => {
      const response = await fetch(url + "/api/store/orders/9b9b9b9b-1111-4111-8111-111111111111/delivery-quote", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountKobo: 2500, provider: "Partner", service: "Standard",
          eta: "Tomorrow", etaVerified: true }),
      });
      assert.equal(response.status, 400);
    });
    assert.equal(called, false);
  } finally { globalThis.fetch = original; }
});
