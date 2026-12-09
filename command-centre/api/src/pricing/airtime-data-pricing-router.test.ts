import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import {
  createAirtimeDataPricingRouter,
  createInternalAirtimeDataPricingRouter,
} from "./airtime-data-pricing-router.js";
import type { AuthenticatedPrincipal } from "../security/principal.js";

const creator: AuthenticatedPrincipal = { subject: "price-maker", roles: ["super_admin"], divisionIds: [], projectIds: [], organisationId: "arftech" };
const approver: AuthenticatedPrincipal = { subject: "independent-approver", roles: ["super_admin"], divisionIds: [], projectIds: [], organisationId: "arftech" };
const ordinary: AuthenticatedPrincipal = { subject: "staff-user", roles: ["division_lead"], divisionIds: [], projectIds: [], organisationId: "arftech" };

async function withServer(router: express.Router, principal?: AuthenticatedPrincipal, run?: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  if (principal) app.use((req, _res, next) => { req.principal = principal as never; next(); });
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run?.(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}

test("airtime/data pricing is restricted to super-admins", async () => {
  await withServer(createAirtimeDataPricingRouter(), ordinary, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing");
    assert.equal(response.status, 403);
  });
});

test("airtime price proposals require canonical key and keep supplier cost in admin record", async () => {
  let inserted: readonly unknown[] = [];
  const db = {
    query: async (_sql: string, values: readonly unknown[] = []) => { inserted = values; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const invalid = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "MTN-500", category: "airtime", providerCostKobo: 48000, customerPriceKobo: 50000 }),
    });
    assert.equal(invalid.status, 400);
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "AIRTIME:100:500", category: "airtime", providerCostKobo: 48000, customerPriceKobo: 50000 }),
    });
    assert.equal(response.status, 201);
    assert.equal(inserted[1], "airtime:100:500");
    assert.equal(inserted[3], 48000);
    assert.equal(inserted[4], 50000);
    assert.equal(inserted[5], creator.subject);
  });
});

test("data keys and price floor are validated before persistence", async () => {
  let inserted = false;
  const db = { query: async () => { inserted = true; return { rows: [] }; }, transaction: async () => ({ rows: [] }) };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "data:mtn:bundle-1", category: "data", providerCostKobo: 5000, customerPriceKobo: 4500 }),
    });
    assert.equal(response.status, 400);
    assert.equal(inserted, false);
  });
});

test("creator cannot approve own price proposal", async () => {
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async () => ({ rows: [{ item_key: "airtime:100:500", created_by: creator.subject }] }) }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + `/admin/airtime-data-pricing/${id}/approve`, { method: "POST" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "independent_approval_required" });
  });
});

test("independent approval assigns the next immutable item version", async () => {
  const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const statements: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values) => {
        statements.push({ sql, values });
        if (sql.includes("SELECT item_key, created_by")) {
          return { rows: [{ item_key: "airtime:100:500", created_by: creator.subject }] };
        }
        if (sql.includes("COALESCE(MAX(version)")) return { rows: [{ next_version: "4" }] };
        return { rows: [] };
      } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), approver, async url => {
    const response = await fetch(url + `/admin/airtime-data-pricing/${id}/approve`, { method: "POST" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id, status: "approved" });
    const versionUpdate = statements.find(item => item.sql.includes("SET status = 'approved'"));
    assert.deepEqual(versionUpdate?.values, [id, 4, approver.subject]);
    assert.equal(statements.some(item => item.sql.includes("pg_advisory_xact_lock")), true);
  });
});

test("internal feed authenticates and publishes approved selling prices with versions only", async () => {
  const db = {
    query: async () => ({ rows: [{
      item_key: "airtime:100:500", currency: "NGN", customer_price_kobo: "50000",
      version: 2, approved_at: "2026-12-09T06:00:00.000Z",
    }] }),
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createInternalAirtimeDataPricingRouter(db as never, "short-secret"), undefined, async url => {
    const response = await fetch(url + "/", { headers: { "x-arftech-pricing-key": "short-secret" } });
    assert.equal(response.status, 401);
  });
  await withServer(createInternalAirtimeDataPricingRouter(db as never, "sync-secret-that-is-at-least-32-chars"), undefined, async url => {
    const denied = await fetch(url + "/");
    assert.equal(denied.status, 401);
    const accepted = await fetch(url + "/", { headers: { "x-arftech-pricing-key": "sync-secret-that-is-at-least-32-chars" } });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.headers.get("cache-control"), "no-store");
    const body = await accepted.json() as { prices: Array<Record<string, unknown>> };
    assert.deepEqual(body.prices[0], {
      item_key: "airtime:100:500", currency: "NGN", customer_price_kobo: 50000,
      version: 2, approved_at: "2026-12-09T06:00:00.000Z",
    });
    assert.equal(JSON.stringify(body).includes("provider_cost"), false);
  });
});
