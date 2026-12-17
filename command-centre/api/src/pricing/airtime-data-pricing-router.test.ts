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

test("Airtime face-value prices are automatically approved at exactly zero markup", async () => {
  const statements: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values) => { statements.push({ sql, values }); return { rows: sql.includes("COALESCE(MAX(version)") ? [{ next_version: 1 }] : [] }; } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const invalid = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "MTN-500", category: "airtime", providerCostKobo: 48000, customerPriceKobo: 50400 }),
    });
    assert.equal(invalid.status, 400);
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "AIRTIME:100:500", category: "airtime", providerCostKobo: 50000, customerPriceKobo: 50000 }),
    });
    assert.equal(response.status, 201);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(body.status, "approved");
    assert.equal(body.customerPriceKobo, 50000);
    assert.equal(body.approvalMode, "automatic_fixed_zero_markup");
    const insert = statements.find(x => x.sql.includes("INSERT INTO airtime_data_price_versions"));
    assert.match(insert?.sql || "", /'approved'/);
    assert.match(insert?.sql || "", /system:fixed-zero-airtime-policy/);
    assert.equal(insert?.values?.[2], 50000);
    assert.equal(insert?.values?.[4], creator.subject);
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
      work({ query: async () => ({ rows: [{ item_key: "data:mtn-data:bundle-a", created_by: creator.subject, category: "data" }] }) }),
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
          return { rows: [{ item_key: "data:mtn-data:bundle-a", created_by: creator.subject, category: "data" }] };
        }
        if (sql.includes("COALESCE(MAX(version)")) return { rows: [{ next_version: "4" }] };
        return { rows: [] };
      } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), approver, async url => {
    const response = await fetch(url + `/admin/airtime-data-pricing/${id}/approve`, { method: "POST" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id, status: "approved" });
    const pendingLock = statements.find(item => item.sql.includes("SELECT item_key, created_by"));
    assert.match(pendingLock?.sql || "", /status = 'pending' FOR UPDATE/);
    const versionUpdate = statements.find(item => item.sql.includes("SET status = 'approved'"));
    assert.ok((versionUpdate?.sql || "").includes("WHERE id = $1::uuid AND status = 'pending'"));
    assert.ok((versionUpdate?.sql || "").includes("approved_by = $3, approved_at = now()"));
    assert.deepEqual(versionUpdate?.values, [id, 4, approver.subject]);
    assert.equal(statements.some(item => item.sql.includes("pg_advisory_xact_lock")), true);
  });
});

test("internal feed publishes fixed-zero Airtime policy and gates each network by provider readiness", async () => {
  const db = {
    query: async (sql: string) => {
      if (sql.includes("FROM airtime_data_price_versions")) return { rows: [{
        item_key: "data:mtn-data:bundle-1", currency: "NGN", customer_price_kobo: "25000",
        version: 2, approved_at: "2026-12-09T06:00:00.000Z",
      }] };
      if (sql.includes("FROM digital_service_categories") && sql.includes("category_code = 'DATA'")) return { rows: [{
        markup_percent: "5.000", status: "approved",
        approved_at: "2026-12-14T15:36:10.982Z", policy_version: 1797262570,
      }] };
      if (sql.includes("FROM airtime_data_markup_settings")) return { rows: [{
        markup_basis_points: 0, updated_at: "2026-12-12T06:00:00.000Z", policy_version: 12,
      }] };
      if (sql.includes("FROM digital_service_price_versions")) return { rows: [{
        service_code: "TIN_REGISTRATION", currency: "NGN", customer_price_kobo: "11000",
        version: 3, approved_at: "2026-12-14T16:00:00.000Z",
      }] };
      if (sql.includes("FROM digital_service_catalog") && !sql.includes("WHERE s.service_code IN")) return { rows: [
        { service_code: "TIN_REGISTRATION", provider_code: "arewa", provider_readiness_status: "verified", service_status: "approved", category_status: "approved", category_approved_at: "2026-12-14T06:00:00.000Z" },
        { service_code: "BVN_VERIFICATION", provider_code: "arewa", provider_readiness_status: "pending_review", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-14T06:00:00.000Z" },
      ] };
      if (sql.includes("FROM digital_service_catalog")) return { rows: [
        { service_code: "MTN_AIRTIME", provider_code: "arewa", provider_readiness_status: "pending_review", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-12T06:00:00.000Z" },
        { service_code: "MTN_DATA", provider_code: "arewa", provider_readiness_status: "pending_review", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-14T06:00:00.000Z" },
        { service_code: "AIRTEL_DATA", provider_code: "arewa", provider_readiness_status: "pending_review", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-14T06:00:00.000Z" },
        { service_code: "GLO_DATA", provider_code: "arewa", provider_readiness_status: "pending_review", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-14T06:00:00.000Z" },
        { service_code: "NINE_MOBILE_DATA", provider_code: "arewa", provider_readiness_status: "pending_review", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-14T06:00:00.000Z" },
        { service_code: "AIRTEL_AIRTIME", provider_code: null, provider_readiness_status: "unverified", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-12T06:00:00.000Z" },
        { service_code: "GLO_AIRTIME", provider_code: null, provider_readiness_status: "unverified", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-12T06:00:00.000Z" },
        { service_code: "NINE_MOBILE_AIRTIME", provider_code: null, provider_readiness_status: "unverified", service_status: "disabled", category_status: "approved", category_approved_at: "2026-12-12T06:00:00.000Z" },
      ] };
      return { rows: [] };
    },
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
    const body = await accepted.json() as {
      prices: Array<Record<string, unknown>>;
      airtime_fixed_zero_policy: { enabled: boolean; markup_basis_points: number; policy_version: number; networks: Array<Record<string, unknown>> };
      data_markup_policy: { enabled: boolean; markup_basis_points: number; policy_version: number; approved_at: string; networks: Array<Record<string, unknown>> };
      digital_service_readiness: Array<Record<string, unknown>>;
    };
    assert.deepEqual(body.prices[0], {
      item_key: "data:mtn-data:bundle-1", currency: "NGN", customer_price_kobo: 25000,
      version: 2, approved_at: "2026-12-09T06:00:00.000Z",
    });
    assert.deepEqual(body.prices[1], {
      item_key: "service:TIN_REGISTRATION", currency: "NGN", customer_price_kobo: 11000,
      version: 3, approved_at: "2026-12-14T16:00:00.000Z",
    });
    assert.deepEqual(body.digital_service_readiness, [
      { service_code: "TIN_REGISTRATION", provider_configured: true, provider_readiness_status: "verified", service_status: "approved", category_approved: true },
      { service_code: "BVN_VERIFICATION", provider_configured: true, provider_readiness_status: "pending_review", service_status: "disabled", category_approved: true },
    ]);
    assert.equal(body.airtime_fixed_zero_policy.enabled, true);
    assert.equal(body.airtime_fixed_zero_policy.markup_basis_points, 0);
    assert.equal(body.airtime_fixed_zero_policy.policy_version, 12);
    assert.equal(body.airtime_fixed_zero_policy.networks.length, 4);
    assert.deepEqual(new Set(body.airtime_fixed_zero_policy.networks.map(x => x.network_code)), new Set(["100", "101", "102", "103"]));
    assert.equal(body.airtime_fixed_zero_policy.networks.find(x => x.network_code === "101")?.provider_readiness_status, "pending_review");
    assert.equal(body.data_markup_policy.enabled, true);
    assert.equal(body.data_markup_policy.markup_basis_points, 500);
    assert.equal(body.data_markup_policy.policy_version, 1797262570);
    assert.equal(body.data_markup_policy.approved_at, "2026-12-14T15:36:10.982Z");
    assert.equal(body.data_markup_policy.networks.length, 4);
    assert.equal(body.data_markup_policy.networks.every(x => x.provider_readiness_status === "pending_review" && x.service_status === "disabled"), true);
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
    assert.equal(body.settings.find(x => x.category === "airtime")?.markupPercent, 0);
    const saved = await fetch(url + "/admin/airtime-data-pricing/markup-settings", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ settings: [
        { category: "data", markupPercent: 7 },
        { category: "sme_data", markupPercent: 6.5 },
      ] }),
    });
    assert.equal(saved.status, 200);
    assert.equal(statements.filter(item => item.sql.includes("INSERT INTO airtime_data_markup_setting_history")).length, 2);
    assert.equal(statements.some(item => item.values?.[0] === "airtime"), false);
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
    assert.deepEqual(await response.json(), { error: "airtime_price_must_equal_face_value" });
    assert.equal(persisted, false);
  });
});

test("Airtime is automatically approved even when no legacy markup setting exists", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async sql => { statements.push(sql); return { rows: sql.includes("COALESCE(MAX(version)") ? [{ next_version: 1 }] : [] }; } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "airtime:100:500", category: "airtime", providerCostKobo: 48000 }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json() as { status: string }).status, "approved");
    assert.equal(statements.some(sql => sql.includes("INSERT INTO airtime_data_price_versions")), true);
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
    for (const [category, scopeKey] of [["data","mtn-data"],["data","airtel-data"],["data","glo-data"],["data","etisalat-data"],["sme_data","mtn"],["sme_data","airtel"],["sme_data","glo"],["sme_data","9mobile"]]) {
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
    assert.equal(writes.length, 16);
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
      const response = await fetch(ordinaryUrl + "/admin/airtime-data-pricing/markup-overrides?category=data&scopeType=network&scopeKey=mtn-data", { method: "DELETE" });
      assert.equal(response.status, 403);
    });
    const response = await fetch(url + "/admin/airtime-data-pricing/markup-overrides?category=data&scopeType=network&scopeKey=mtn-data", { method: "DELETE" });
    assert.equal(response.status, 200);
    assert.equal(statements.some(item => item.sql.includes("DELETE FROM airtime_data_markup_overrides")), true);
    const audit = statements.find(item => item.sql.includes("INSERT INTO airtime_data_markup_override_history"));
    assert.match(audit?.sql || "", /'deleted'/);
    assert.deepEqual(audit?.values, ["data", "network", "mtn-data", 825, creator.subject]);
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

test("network markup override takes precedence over category markup", async () => {
  let categoryFallbackRead = false;
  const db = {
    query: async (sql: string) => {
      if (sql.includes("FROM airtime_data_markup_overrides")) return { rows: [{ markup_basis_points: 750 }] };
      if (sql.includes("FROM airtime_data_markup_settings")) { categoryFallbackRead = true; return { rows: [{ markup_basis_points: 500 }] }; }
      return { rows: [] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "data:mtn-data:bundle-network", category: "data", providerCostKobo: 10000, customerPriceKobo: 10750 }),
    });
    assert.equal(response.status, 201);
    assert.equal(categoryFallbackRead, false);
  });
});

test("category markup is used when no item or network override exists", async () => {
  let overrideRead = false;
  let categoryRead = false;
  const db = {
    query: async (sql: string) => {
      if (sql.includes("FROM airtime_data_markup_overrides")) { overrideRead = true; return { rows: [] }; }
      if (sql.includes("FROM airtime_data_markup_settings")) { categoryRead = true; return { rows: [{ markup_basis_points: 500 }] }; }
      return { rows: [] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "data:mtn-data:bundle-category", category: "data", providerCostKobo: 10000, customerPriceKobo: 10500 }),
    });
    assert.equal(response.status, 201);
    assert.equal(overrideRead, true);
    assert.equal(categoryRead, true);
  });
});

test("removing a network override restores category markup for subsequent proposals", async () => {
  let networkOverridePresent = true;
  const db = {
    query: async (sql: string) => {
      if (sql.includes("FROM airtime_data_markup_overrides")) {
        return { rows: networkOverridePresent ? [{ markup_basis_points: 750 }] : [] };
      }
      if (sql.includes("FROM airtime_data_markup_settings")) return { rows: [{ markup_basis_points: 500 }] };
      return { rows: [] };
    },
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async sql => {
        if (sql.includes("SELECT markup_basis_points FROM airtime_data_markup_overrides")) {
          return { rows: networkOverridePresent ? [{ markup_basis_points: 750 }] : [] };
        }
        if (sql.includes("DELETE FROM airtime_data_markup_overrides")) networkOverridePresent = false;
        return { rows: [] };
      } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const removed = await fetch(url + "/admin/airtime-data-pricing/markup-overrides?category=data&scopeType=network&scopeKey=mtn-data", { method: "DELETE" });
    assert.equal(removed.status, 200);
    const proposal = await fetch(url + "/admin/airtime-data-pricing", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemKey: "data:mtn-data:bundle-after-removal", category: "data", providerCostKobo: 10000, customerPriceKobo: 10500 }),
    });
    assert.equal(proposal.status, 201);
    assert.equal(networkOverridePresent, false);
  });
});

test("SME Data proposals require their own canonical key and category markup", async () => {
  let inserted = false;
  const db = { query: async (sql: string) => sql.includes("SELECT markup_basis_points") ? ({ rows: [{ markup_basis_points: 650 }] }) : (inserted = true, { rows: [] }), transaction: async () => ({ rows: [] }) };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const invalid = await fetch(url + "/admin/airtime-data-pricing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemKey: "data:mtn-data:bundle-1", category: "sme_data", providerCostKobo: 10000 }) });
    assert.equal(invalid.status, 400);
    assert.equal(inserted, false);
    const valid = await fetch(url + "/admin/airtime-data-pricing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemKey: "sme-data:mtn:bundle-1", category: "sme_data", providerCostKobo: 10000 }) });
    assert.equal(valid.status, 201);
    assert.equal(inserted, true);
  });
});


test("markup override listing is super-admin only and returns normalized network and bundle scopes", async () => {
  const reads: string[] = [];
  const db = {
    query: async (sql: string) => {
      reads.push(sql);
      return { rows: [
        { category: "data", scope_type: "network", scope_key: "mtn-data", markup_basis_points: 750, updated_by: "price-maker", updated_at: "2026-12-17T10:00:00.000Z" },
        { category: "sme_data", scope_type: "item", scope_key: "sme-data:9mobile:bundle-a", markup_basis_points: 825, updated_by: "price-maker", updated_at: "2026-12-17T11:00:00.000Z" },
      ] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), ordinary, async url => {
    const denied = await fetch(url + "/admin/airtime-data-pricing/markup-overrides");
    assert.equal(denied.status, 403);
  });
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing/markup-overrides");
    assert.equal(response.status, 200);
    const body = await response.json() as { overrides: Array<Record<string, unknown>> };
    assert.deepEqual(body.overrides, [
      { category: "data", scopeType: "network", scopeKey: "mtn-data", markupPercent: 7.5, updatedBy: "price-maker", updatedAt: "2026-12-17T10:00:00.000Z" },
      { category: "sme_data", scopeType: "item", scopeKey: "sme-data:9mobile:bundle-a", markupPercent: 8.25, updatedBy: "price-maker", updatedAt: "2026-12-17T11:00:00.000Z" },
    ]);
    assert.match(reads[0] ?? "", /ORDER BY category, scope_type, scope_key/);
  });
});

test("removing a missing markup override returns 404 without writing a deletion audit event", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async sql => { statements.push(sql); return { rows: [] }; } }),
  };
  await withServer(createAirtimeDataPricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/airtime-data-pricing/markup-overrides?category=data&scopeType=network&scopeKey=mtn-data", { method: "DELETE" });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "markup_override_not_found" });
    assert.equal(statements.some(sql => sql.includes("DELETE FROM airtime_data_markup_overrides")), false);
    assert.equal(statements.some(sql => sql.includes("INSERT INTO airtime_data_markup_override_history")), false);
  });
});
