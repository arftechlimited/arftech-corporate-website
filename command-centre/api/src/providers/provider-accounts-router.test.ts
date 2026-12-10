import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createProviderAccountsRouter } from "./provider-accounts-router.js";
import type { AuthenticatedPrincipal } from "../security/principal.js";

const admin: AuthenticatedPrincipal = {
  subject: "finance-admin", roles: ["super_admin"], divisionIds: [], projectIds: [], organisationId: "arftech",
};
const ordinary: AuthenticatedPrincipal = {
  subject: "staff-user", roles: ["staff"], divisionIds: [], projectIds: [], organisationId: "arftech",
};

async function withServer(principal: AuthenticatedPrincipal, router: express.Router, run: (url: string) => Promise<void>) {
  const app = express();
  app.use((req, _res, next) => { req.principal = principal as never; next(); });
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}

test("provider balance endpoint is restricted to finance leadership roles", async () => {
  await withServer(ordinary, createProviderAccountsRouter(), async url => {
    const response = await fetch(url + "/admin/provider-accounts");
    assert.equal(response.status, 403);
  });
});

test("unconfigured provider credentials return explicit unavailable states", async () => {
  await withServer(admin, createProviderAccountsRouter(), async url => {
    const response = await fetch(url + "/admin/provider-accounts");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json() as { paystack: { status: string }; arewaSmart: { status: string } };
    assert.equal(body.paystack.status, "not_configured");
    assert.equal(body.arewaSmart.status, "not_configured");
  });
});

test("provider endpoint reads balances only and never returns credentials", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; authorization: string | null }> = [];
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("http://127.0.0.1:")) return originalFetch(input, init);
    calls.push({ url, method: init?.method || "GET", authorization: new Headers(init?.headers).get("authorization") });
    const payload = url.includes("paystack")
      ? { status: true, data: [{ currency: "NGN", balance: 1234567 }] }
      : { data: { currency: "NGN", balance: "4500.00", bonus: "50.00", ref_bonus: "10.00", hold_amount: "100.00", status: "active" } };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    await withServer(admin, createProviderAccountsRouter("paystack-secret", "arewa-secret"), async url => {
      const response = await fetch(url + "/admin/provider-accounts");
      const body = await response.json() as {
        paystack: { status: string; balances: Array<{ balance: string }> };
        arewaSmart: { status: string; balance: string };
      };
      assert.equal(response.status, 200);
      assert.equal(body.paystack.status, "available");
      assert.equal(body.paystack.balances[0]?.balance, "12345.67");
      assert.equal(body.arewaSmart.status, "available");
      assert.equal(body.arewaSmart.balance, "4500");
      assert.equal(JSON.stringify(body).includes("paystack-secret"), false);
      assert.equal(JSON.stringify(body).includes("arewa-secret"), false);
    });
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.method === "GET"));
    assert.ok(calls.some(call => call.url.endsWith("/balance") && call.authorization === "Bearer paystack-secret"));
    assert.ok(calls.some(call => call.url.endsWith("/api/v1/wallet/balance") && call.authorization === "Bearer arewa-secret"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
