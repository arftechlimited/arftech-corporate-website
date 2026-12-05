import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createInternalServicePricingRouter, createServicePricingRouter } from "./service-pricing-router.js";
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

test("pricing administration rejects users without super-admin role", async () => {
  await withServer(createServicePricingRouter(), ordinary, async url => {
    const response = await fetch(url + "/admin/service-pricing");
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "insufficient_permission" });
  });
});

test("pricing proposal records supplier cost privately and remains pending", async () => {
  let saved: unknown[] = [];
  const db = {
    query: async (_sql: string, values: readonly unknown[] = []) => { saved = [...values]; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-pricing/BVN_VERIFICATION", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 10000, customerPriceKobo: 20000 }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json() as { status: string }).status, "pending");
    assert.equal(saved[1], "BVN_VERIFICATION");
    assert.equal(saved[2], 10000);
    assert.equal(saved[3], 20000);
    assert.equal(saved[4], creator.subject);
  });
});

test("pricing proposal rejects a customer price below supplier cost", async () => {
  let inserted = false;
  const db = {
    query: async () => { inserted = true; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-pricing/BVN_VERIFICATION", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 10000, customerPriceKobo: 9000 }),
    });
    assert.equal(response.status, 400);
    assert.equal(inserted, false);
  });
});

test("creator cannot approve their own proposed price", async () => {
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async () => ({ rows: [{ service_code: "BVN_VERIFICATION", created_by: creator.subject }] }) }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + `/admin/service-pricing/${id}/approve`, { method: "POST" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "independent_approval_required" });
  });
});

test("a different super-admin can approve a pending price", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async sql => { statements.push(sql); return { rows: [{ service_code: "BVN_VERIFICATION", created_by: creator.subject }] }; } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + `/admin/service-pricing/${id}/approve`, { method: "POST" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id, status: "approved" });
    assert.equal(statements.length, 4);
  });
});

test("internal pricing sync requires its secret and returns only approved customer prices", async () => {
  const db = { query: async (sql: string) => sql.includes("digital_service_item_price_versions")
    ? ({ rows: [{
        item_key: "airtime:100:500", currency: "NGN", customer_price_kobo: "52000",
        approved_at: "2026-12-04T12:05:00.000Z",
        provider_cost_kobo: "50000",
      }] })
    : ({ rows: [{
        service_code: "BVN_VERIFICATION", currency: "NGN", customer_price_kobo: "20000",
        approved_at: "2026-12-04T12:00:00.000Z",
        provider_cost_kobo: "10000",
      }] }),
    transaction: async () => ({ rows: [] }) };
  await withServer(createInternalServicePricingRouter(db as never, "sync-secret"), undefined, async url => {
    const denied = await fetch(url + "/");
    assert.equal(denied.status, 401);
    const accepted = await fetch(url + "/", { headers: { "x-arftech-pricing-key": "sync-secret" } });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.headers.get("cache-control"), "no-store");
    const body = await accepted.json() as { prices: Array<Record<string, unknown>> };
    assert.deepEqual(body.prices, [
      {
        service_code: "BVN_VERIFICATION", currency: "NGN", customer_price_kobo: 20000,
        approved_at: "2026-12-04T12:00:00.000Z",
      },
      {
        itemKey: "airtime:100:500", currency: "NGN", sellingPriceMinor: 52000,
        approved_at: "2026-12-04T12:05:00.000Z",
      },
    ]);
    assert.equal(JSON.stringify(body).includes("provider_cost"), false);
    assert.equal(JSON.stringify(body).includes("50000"), false);
  });
});


test("item pricing proposal is private, pending, and keyed to a validated catalogue item", async () => {
  let saved: unknown[] = [];
  const db = {
    query: async (_sql: string, values: readonly unknown[] = []) => { saved = [...values]; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-item-pricing/airtel-data-2gb/proposals", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 50000, customerPriceKobo: 60000 }),
    });
    assert.equal(response.status, 201);
    const body = await response.json() as { id: string; itemKey: string; status: string };
    assert.equal(body.itemKey, "airtel-data-2gb");
    assert.equal(body.status, "pending");
    assert.equal(typeof body.id, "string");
    assert.equal(saved[1], "airtel-data-2gb");
    assert.equal(saved[2], 50000);
    assert.equal(saved[3], 60000);
    assert.equal(saved[4], creator.subject);
  });
});

test("item pricing rejects unsafe keys and prices below supplier cost", async () => {
  let inserted = false;
  const db = {
    query: async () => { inserted = true; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const invalidKey = await fetch(url + "/admin/service-item-pricing/MTN%2F2GB/proposals", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 10000, customerPriceKobo: 12000 }),
    });
    assert.equal(invalidKey.status, 400);
    const belowCost = await fetch(url + "/admin/service-item-pricing/mtn-2gb/proposals", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 12000, customerPriceKobo: 11000 }),
    });
    assert.equal(belowCost.status, 400);
    assert.equal(inserted, false);
  });
});

test("item pricing approval requires a different super-admin and serializes by item key", async () => {
  const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async sql => {
        statements.push(sql);
        return { rows: [{ item_key: "mtn-data-2gb", created_by: creator.subject }] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + `/admin/service-item-pricing/versions/${id}/approve`, { method: "POST" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id, status: "approved" });
    assert.equal(statements.length, 4);
    assert.match(statements[1]!, /pg_advisory_xact_lock/);
  });
});


test("item pricing preserves case-sensitive provider bundle keys", async () => {
  let saved: unknown[] = [];
  const db = {
    query: async (_sql: string, values: readonly unknown[] = []) => { saved = [...values]; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-item-pricing/data:mtn-data:Plan_2GB/proposals", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 50000, customerPriceKobo: 55000 }),
    });
    assert.equal(response.status, 201);
    const body = await response.json() as { itemKey: string; status: string };
    assert.equal(body.itemKey, "data:mtn-data:Plan_2GB");
    assert.equal(body.status, "pending");
    assert.equal(saved[1], "data:mtn-data:Plan_2GB");
  });
});
