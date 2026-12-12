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
    query: async (sql: string, values: readonly unknown[] = []) => { if (sql.includes("SELECT markup_basis_points")) return { rows: [{ markup_basis_points: 500 }] }; inserted = values; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const invalid = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "MTN-500", category: "airtime", providerCostKobo: 48000, customerPriceKobo: 50400 }),
    });
    assert.equal(invalid.status, 400);
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "AIRTIME:100:500", category: "airtime", providerCostKobo: 48000, customerPriceKobo: 50400 }),
    });
    assert.equal(response.status, 201);
    assert.equal(inserted[1], "airtime:100:500");
    assert.equal(inserted[3], 48000);
    assert.equal(inserted[4], 50400);
    assert.equal(inserted[5], creator.subject);
  });
});

test("SME Data proposals use a separate canonical namespace and category", async () => {
  let inserted: readonly unknown[] = [];
  const db = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      if (sql.includes("SELECT markup_basis_points")) return { rows: [{ markup_basis_points: 825 }] };
      inserted = values;
      return { rows: [] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const invalid = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "sme-data:mtn:bundle-a", category: "data", providerCostKobo: 40000 }),
    });
    assert.equal(invalid.status, 400);
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "SME-DATA:MTN:bundle-a", category: "sme_data", providerCostKobo: 40000 }),
    });
    assert.equal(response.status, 201);
    assert.equal(inserted[1], "sme-data:mtn:bundle-a");
    assert.equal(inserted[2], "sme_data");
  });
});
test("data keys and price floor are validated before persistence", async () => {
  let inserted = false;
  const db = { query: async (sql: string) => { if (!sql.includes("markup_overrides") && !sql.includes("markup_settings")) inserted = true; return { rows: [] }; }, transaction: async () => ({ rows: [] }) };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "data:mtn-data:bundle-1", category: "data", providerCostKobo: 5000, customerPriceKobo: 4500 }),
    });
    assert.equal(response.status, 400);
    assert.equal(inserted, false);
  });
});


test("price proposals reject network identifiers outside the official provider catalogue", async () => {
  let inserted = false;
  const db = {
    query: async (sql: string) => { if (sql.includes("SELECT markup_basis_points")) return { rows: [{ markup_basis_points: 500 }] }; inserted = true; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    for (const item of [
      { itemKey: "airtime:999:500", category: "airtime", providerCostKobo: 48000 },
      { itemKey: "data:mtn:bundle-a", category: "data", providerCostKobo: 5000 },
    ]) {
      const response = await fetch(url + "/admin/airtime-data-pricing", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(item),
      });
      assert.equal(response.status, 400);
    }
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
    query: async () => ({ rows: [
      { item_key: "airtime:100:500", currency: "NGN", customer_price_kobo: "50000", version: 2, approved_at: "2026-12-09T06:00:00.000Z" },
      { item_key: "sme-data:mtn:bundle-a", currency: "NGN", customer_price_kobo: "42500", version: 1, approved_at: "2026-12-12T06:00:00.000Z" },
    ] }),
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
    assert.equal(body.prices.some(price => price.item_key === "sme-data:mtn:bundle-a" && price.customer_price_kobo === 42500 && price.version === 1), true);
    assert.equal(JSON.stringify(body).includes("provider_cost"), false);
  });
});

test("markup settings are super-admin controlled and every category change is recorded", async () => {
  const statements: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const db = {
    query: async () => ({ rows: [
      { category: "airtime", markup_basis_points: 500, updated_by: creator.subject, updated_at: "2026-12-09T00:00:00.000Z" },
    ] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values) => { statements.push({ sql, values }); return { rows: [] }; } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), ordinary, async url => {
    const denied = await fetch(url + "/admin/airtime-data-pricing/markup-settings");
    assert.equal(denied.status, 403);
  });
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const read = await fetch(url + "/admin/airtime-data-pricing/markup-settings");
    assert.equal(read.status, 200);
    const body = await read.json() as { settings: Array<{ category: string; markupPercent: number }> };
    assert.equal(body.settings[0]?.markupPercent, 5);
    const saved = await fetch(url + "/admin/airtime-data-pricing/markup-settings", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ settings: [
        { category: "airtime", markupPercent: 5.25 },
        { category: "data", markupPercent: 7 },
        { category: "sme_data", markupPercent: 8.25 },
        { category: "other_services", markupPercent: 3.5 },
      ] }),
    });
    assert.equal(saved.status, 200);
    assert.equal(statements.filter(item => item.sql.includes("INSERT INTO airtime_data_markup_setting_history")).length, 4);
    assert.equal(statements.some(item => item.values?.[0] === "airtime" && item.values?.[1] === 525), true);
    assert.equal(statements.some(item => item.values?.[0] === "sme_data" && item.values?.[1] === 825), true);
  });
});

test("server rejects browser price values that do not match the saved markup", async () => {
  let persisted = false;
  const db = {
    query: async (sql: string) => sql.includes("SELECT markup_basis_points")
      ? ({ rows: [{ markup_basis_points: 500 }] })
      : (persisted = true, { rows: [] }),
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "airtime:100:500", category: "airtime", providerCostKobo: 48000, customerPriceKobo: 50000 }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "customer_price_does_not_match_saved_markup" });
    assert.equal(persisted, false);
  });
});

test("server refuses proposals when category markup has not been configured", async () => {
  let persisted = false;
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "airtime:100:500", category: "airtime", providerCostKobo: 48000 }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "markup_not_configured_for_category_or_override" });
    assert.equal(persisted, false);
  });
});

test("markup overrides are super-admin controlled and item scope is saved to history", async () => {
  const statements: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values) => { statements.push({ sql, values }); return { rows: [] }; } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), ordinary, async url => {
    const denied = await fetch(url + "/admin/airtime-data-pricing/markup-overrides", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "data", scopeType: "item", scopeKey: "data:mtn-data:bundle-a", markupPercent: 8 }),
    });
    assert.equal(denied.status, 403);
  });
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const saved = await fetch(url + "/admin/airtime-data-pricing/markup-overrides", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "data", scopeType: "item", scopeKey: "DATA:MTN-DATA:BUNDLE-A", markupPercent: 8.25 }),
    });
    assert.equal(saved.status, 200);
    assert.equal(statements.some(x => x.sql.includes("INSERT INTO airtime_data_markup_overrides") && x.values?.[3] === 825), true);
    assert.equal(statements.some(x => x.sql.includes("INSERT INTO airtime_data_markup_override_history")), true);
    const smeSaved = await fetch(url + "/admin/airtime-data-pricing/markup-overrides", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "sme_data", scopeType: "item", scopeKey: "SME-DATA:MTN:BUNDLE-A", markupPercent: 9 }),
    });
    assert.equal(smeSaved.status, 200);
    assert.equal(statements.some(x => x.sql.includes("INSERT INTO airtime_data_markup_overrides") && x.values?.[0] === "sme_data" && x.values?.[2] === "sme-data:mtn:bundle-a"), true);
    const invalid = await fetch(url + "/admin/airtime-data-pricing/markup-overrides", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "other_services", scopeType: "network", scopeKey: "mtn", markupPercent: 8 }),
    });
    assert.equal(invalid.status, 400);
  });
});

test("network overrides accept only the official airtime and data network keys", async () => {
  const writes: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (_sql, values) => { writes.push([...(values || [])]); return { rows: [] }; } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    for (const [category, scopeKey] of [["airtime","100"],["airtime","101"],["airtime","102"],["airtime","103"],["data","mtn-data"],["data","airtel-data"],["data","glo-data"],["data","etisalat-data"],["sme_data","mtn"],["sme_data","airtel"],["sme_data","glo"],["sme_data","9mobile"]]) {
      const response = await fetch(url + "/admin/airtime-data-pricing/markup-overrides", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, scopeType: "network", scopeKey, markupPercent: 7.5 }),
      });
      assert.equal(response.status, 200, category + ":" + scopeKey);
    }
    const invalid = await fetch(url + "/admin/airtime-data-pricing/markup-overrides", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "airtime", scopeType: "network", scopeKey: "999", markupPercent: 7.5 }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(writes.length, 24);
  });
});


test("removing an override deletes the active rule and appends a deletion audit event", async () => {
  const statements: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values) => {
        statements.push({ sql, values });
        if (sql.includes("SELECT markup_basis_points FROM airtime_data_markup_overrides")) {
          return { rows: [{ markup_basis_points: 825 }] };
        }
        return { rows: [] };
      } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    await withServer(createAirtimeDataPricingRouter(db as never), ordinary, async ordinaryUrl => {
      const response = await fetch(ordinaryUrl + "/admin/airtime-data-pricing/markup-overrides?category=airtime&scopeType=network&scopeKey=100", { method: "DELETE" });
      assert.equal(response.status, 403);
    });
    const response = await fetch(url + "/admin/airtime-data-pricing/markup-overrides?category=airtime&scopeType=network&scopeKey=100", { method: "DELETE" });
    assert.equal(response.status, 200);
    assert.equal(statements.some(item => item.sql.includes("DELETE FROM airtime_data_markup_overrides")), true);
    const audit = statements.find(item => item.sql.includes("INSERT INTO airtime_data_markup_override_history"));
    assert.match(audit?.sql || "", /'deleted'/);
    assert.deepEqual(audit?.values, ["airtime", "network", "100", 825, creator.subject]);
  });
});

test("exact item markup override takes precedence over network and category markup", async () => {
  let overrideSql = "";
  const db = {
    query: async (sql: string) => {
      if (sql.includes("FROM airtime_data_markup_overrides")) {
        overrideSql = sql;
        return { rows: [{ markup_basis_points: 825 }] };
      }
      if (sql.includes("FROM airtime_data_markup_settings")) return { rows: [{ markup_basis_points: 500 }] };
      return { rows: [] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "data:mtn-data:bundle-a", category: "data", providerCostKobo: 10000, customerPriceKobo: 10825 }),
    });
    assert.equal(response.status, 201);
    assert.match(overrideSql, /ORDER BY CASE scope_type/);
  });
});

test("other digital service prices accept canonical service keys", async () => {
  let inserted = false;
  const db = { query: async (sql: string) => { if (sql.includes("SELECT markup_basis_points")) return { rows: [{ markup_basis_points: 350 }] }; inserted = true; return { rows: [] }; }, transaction: async () => ({ rows: [] }) };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "service:electricity:abuja-prepaid", category: "other_services", providerCostKobo: 10000, customerPriceKobo: 10350 }),
    });
    assert.equal(response.status, 201);
    assert.equal(inserted, true);
  });
});
