import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createInternalServicePricingRouter, createServicePricingRouter } from "./service-pricing-router.js";
import type { AuthenticatedPrincipal } from "../security/principal.js";

const creator: AuthenticatedPrincipal = { subject: "price-maker", roles: ["super_admin"], divisionIds: [], projectIds: [], organisationId: "arftech" };
const approver: AuthenticatedPrincipal = { subject: "independent-approver", roles: ["super_admin"], divisionIds: [], projectIds: [], organisationId: "arftech" };
const ordinary: AuthenticatedPrincipal = { subject: "division-user", roles: ["division_lead"], divisionIds: [], projectIds: [], organisationId: "arftech" };
const staff: AuthenticatedPrincipal = { subject: "staff-proposer", roles: ["staff"], divisionIds: [], projectIds: [], organisationId: "arftech" };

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

test("identity markup cannot overwrite an existing pending proposal", async () => {
  let sql = "";
  const db = {
    query: async (statement: string) => { sql = statement; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-categories/BVN_VERIFICATION/propose-markup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ markupPercent: 12 }),
    });
    assert.equal(response.status, 409);
    assert.match(sql, /proposed_markup_percent IS NULL AND proposed_by IS NULL/);
  });
});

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
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values = []) => {
        if (sql.includes("INSERT INTO digital_service_price_versions")) saved = [...values];
        if (sql.includes("MAX(version)")) return { rows: [{ next_version: 1 }] };
        return { rows: [] };
      } }),
  };  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-pricing/BVN_VERIFICATION", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 10000, customerPriceKobo: 20000 }),
    });
    assert.equal(response.status, 201);
    const body = await response.json() as { status: string; version: number };
    assert.equal(body.status, "pending");
    assert.equal(body.version, 1);
    assert.equal(saved[1], "BVN_VERIFICATION");
    assert.equal(saved[2], 10000);
    assert.equal(saved[3], 20000);
    assert.equal(saved[4], "fixed_override");
    assert.equal(saved[5], creator.subject);
  });
});


test("category-markup proposal stores supplier cost without a fixed customer price", async () => {
  let saved: unknown[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values = []) => {
        if (sql.includes("INSERT INTO digital_service_price_versions")) saved = [...values];
        if (sql.includes("MAX(version)")) return { rows: [{ next_version: 1 }] };
        return { rows: [] };
      } }),
  };  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-pricing/MTN_AIRTIME", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 9500, pricingMode: "category_markup" }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json() as { pricingMode: string }).pricingMode, "category_markup");
    assert.equal(saved[1], "MTN_AIRTIME");
    assert.equal(saved[2], 9500);
    assert.equal(saved[3], null);
    assert.equal(saved[4], "category_markup");
    assert.equal(saved[5], creator.subject);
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

test("Super Admin publishes supplier cost directly using the current category markup", async () => {
  const statements: string[] = [];
  const values: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, params = []) => {
        statements.push(sql); values.push([...params]);
        if (sql.includes("SELECT s.service_code, s.category_code, c.markup_percent")) {
          return { rows: [{ service_code: "BVN_VERIFICATION", category_code: "BVN_VERIFICATION", markup_percent: "10" }] };
        }
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-pricing/BVN_VERIFICATION/cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 10000 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as {
      id: string; serviceCode: string; providerCostKobo: number;
      markupPercent: number; customerPriceKobo: number; version: number; status: string;
    };
    assert.match(body.id, /^[0-9a-f-]{36}$/i);
    assert.deepEqual({ ...body, id: undefined }, {
      id: undefined, serviceCode: "BVN_VERIFICATION", providerCostKobo: 10000,
      markupPercent: 10, customerPriceKobo: 11000, version: 1, status: "published",
    });
    assert.match(statements[2]!, /MAX\(version\)/);
    assert.match(statements[3]!, /status='superseded'/);
    assert.match(statements[4]!, /pricing_mode,status,created_by,approved_by,approved_at,version,markup_percent_snapshot/);
    assert.match(statements[4]!, /'category_markup','approved'/);
    assert.match(statements[5]!, /service_supplier_cost/);
    assert.equal(values[4]?.[2], 10000);
    assert.equal(values[4]?.[3], creator.subject);
    assert.equal(values[4]?.[4], 1);
    assert.equal(values[4]?.[5], 10);
  });
});

test("Super Admin publishes category markup directly without a second approval", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values = []) => {
        statements.push(sql);
        if (sql.includes("SELECT category_code, markup_percent")) return { rows: [{ category_code: "DATA", markup_percent: "5" }] };
        if (sql.includes("SELECT DISTINCT ON (p.service_code)")) return { rows: [{ service_code: "MTN_DATA", provider_cost_kobo: "10000" }] };
        if (sql.includes("MAX(version)")) return { rows: [{ next_version: 2 }] };
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-categories/DATA/markup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ markupPercent: 7.5 }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      categoryCode: "DATA", previousMarkupPercent: 5, markupPercent: 7.5, republishedServices: 1, status: "published",
    });
    assert.match(statements[1]!, /markup_percent = \$2/);
    assert.match(statements[1]!, /proposed_markup_percent = NULL/);
    assert.match(statements[2]!, /SELECT DISTINCT ON/);
    assert.match(statements[5]!, /status='superseded'/);
    assert.match(statements[6]!, /markup_percent_snapshot/);
    assert.equal(statements[6]!.includes("'category_markup','approved'"), true);
    assert.match(statements[7]!, /digital_service_approval_audit/);
    assert.match(statements[7]!, /sole_super_admin/);
  });
});

test("markup publishing is restricted to Super Admin", async () => {
  await withServer(createServicePricingRouter(), ordinary, async url => {
    const response = await fetch(url + "/admin/service-categories/DATA/markup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ markupPercent: 7.5 }),
    });
    assert.equal(response.status, 403);
  });
});

test("provider review request records a provider code and evidence reference but does not verify it", async () => {
  let sql = "", values: readonly unknown[] = [];
  const db = {
    query: async (statement: string, params: readonly unknown[] = []) => {
      sql = statement; values = params;
      return { rows: [{ service_code: "MTN_AIRTIME", provider_readiness_status: "pending_review" }] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_AIRTIME/request-provider-review", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCode: "PAYMENT_PARTNER_A", evidenceReference: "CONTRACT-REF-2026-001" }),
    });
    assert.equal(response.status, 202);
    assert.match(sql, /provider_readiness_status = 'pending_review'/);
    assert.match(sql, /provider_readiness_status IN \('unverified','rejected'\)/);
    assert.match(sql, /provider_readiness_rejected_by = NULL/);
    assert.match(sql, /provider_readiness_rejected_at = NULL/);
    assert.equal(values[0], "MTN_AIRTIME");
    assert.equal(values[1], "PAYMENT_PARTNER_A");
    assert.equal(values[2], creator.subject);
    assert.equal(values[3], "CONTRACT-REF-2026-001");
  });
});

test("provider review cannot be approved by its proposer", async () => {
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async () => ({ rows: [{ provider_readiness_proposed_by: creator.subject }] }) }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_AIRTIME/approve-provider-review", { method: "POST" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "independent_approval_required" });
  });
});

test("a different super-admin can verify a pending provider review", async () => {
  const statements: string[] = [];
  const queryValues: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values = []) => { statements.push(sql); queryValues.push([...values]); return { rows: [{ provider_readiness_proposed_by: creator.subject }] }; } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_AIRTIME/approve-provider-review", { method: "POST" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { serviceCode: "MTN_AIRTIME", providerReadinessStatus: "verified" });
    assert.match(statements[1]!, /provider_readiness_status = 'verified'/);
    assert.match(statements[1]!, /provider_readiness_verified_by = \$2/);
  });
});

test("configured sole super-admin can verify their own provider review with an audit reason", async () => {
  const statements: string[] = [];
  const queryValues: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values = []) => { statements.push(sql); queryValues.push([...values]); return { rows: [{ provider_readiness_proposed_by: creator.subject }] }; } }),
  };
  await withServer(createServicePricingRouter(db as never, undefined, creator.subject), creator, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_DATA/approve-provider-review", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ approvalReason: "Reviewed official Arewa Smart documentation and provider mapping." }),
    });
    assert.equal(response.status, 200);
    assert.match(statements[2]!, /digital_service_approval_audit/);
    assert.equal(queryValues[2]?.[3], "sole_super_admin");
  });
});

test("sole super-admin self-approval is blocked without the configured identity and reason", async () => {
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async () => ({ rows: [{ provider_readiness_proposed_by: creator.subject }] }) }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_DATA/approve-provider-review", { method: "POST" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "independent_approval_required" });
  });
});

test("provider review rejection requires a different super-admin and records the reason", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async sql => {
        statements.push(sql);
        return { rows: [{ provider_readiness_proposed_by: creator.subject }] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_AIRTIME/reject-provider-review", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ note: "Contract evidence could not be confirmed." }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { serviceCode: "MTN_AIRTIME", providerReadinessStatus: "rejected" });
    assert.match(statements[1]!, /provider_readiness_status = 'rejected'/);
    assert.match(statements[1]!, /provider_readiness_rejected_by = \$2/);
    assert.match(statements[1]!, /provider_readiness_review_note = \$3/);
  });
});

test("service activation remains gated when provider readiness or category approval is missing", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("SELECT u.id, m.organisation_id")) return { rows: [{ id: "staff-user", organisation_id: "00000000-0000-4000-8000-000000000001" }] };
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), staff, async url => {
    const response = await fetch(url + "/admin/service-catalog/BVN_VERIFICATION/request-activation", { method: "POST" });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "provider_or_category_not_ready" });
    const gate = statements.find(sql => sql.includes("digital_service_categories"));
    assert.ok(gate);
    assert.match(gate!, /provider_readiness_status='verified'/);
    assert.match(gate!, /provider_code IS NOT NULL/);
    assert.match(gate!, /c.status='approved'/);
    assert.match(gate!, /c.approved_at IS NOT NULL/);
    assert.match(gate!, /c.category_code IN \('AIRTIME','DATA'\) OR EXISTS/);
    assert.match(gate!, /digital_service_price_versions/);
  });
});

test("verified DATA creates a pending Admin approval under the category-markup policy", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("SELECT u.id, m.organisation_id")) return { rows: [{ id: "staff-user", organisation_id: "00000000-0000-4000-8000-000000000001" }] };
        if (sql.includes("FROM digital_service_catalog s")) return { rows: [{ service_code: "MTN_DATA", display_name: "MTN data", provider_code: "arewa", category_code: "DATA", status: "disabled", activation_proposed_by: null }] };
        if (sql.includes("FROM approval_policies")) return { rows: [{ approver_roles: ["super_admin"], active: true }] };
        if (sql.includes("FROM approval_policy_stages")) return { rows: [{ stage_number: 1, approver_roles: ["super_admin"], assigned_to_user_id: null }] };
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), staff, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_DATA/request-activation", { method: "POST" });
    assert.equal(response.status, 202);
    const body = await response.json() as { serviceCode: string; status: string; approvalId: string };
    assert.equal(body.serviceCode, "MTN_DATA");
    assert.equal(body.status, "pending");
    assert.ok(body.approvalId);
    assert.ok(statements.some(sql => sql.includes("INSERT INTO approvals")));
    assert.ok(statements.some(sql => sql.includes("INSERT INTO approval_stages")));
    assert.ok(statements.some(sql => sql.includes("UPDATE digital_service_catalog")));
  });
});

test("only Staff can submit service activation proposals", async () => {
  let writes = 0;
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async () => { writes += 1; return { rows: [] }; },
  };
  await withServer(createServicePricingRouter(db as never), ordinary, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_DATA/request-activation", { method: "POST" });
    assert.equal(response.status, 403);
    assert.equal(writes, 0);
  });
});

test("Staff can view the limited activation catalogue but not provider evidence or pricing data", async () => {
  let sql = "";
  const db = { query: async (statement: string) => { sql = statement; return { rows: [{ service_code: "MTN_DATA", display_name: "MTN Data", status: "disabled", provider_readiness_status: "verified", category_code: "DATA", category_status: "approved" }] }; }, transaction: async () => ({ rows: [] }) };
  await withServer(createServicePricingRouter(db as never), staff, async url => {
    const response = await fetch(url + "/admin/service-activation-catalog");
    assert.equal(response.status, 200);
    const body = await response.json() as { services: Array<Record<string, unknown>> };
    assert.equal(body.services[0]?.service_code, "MTN_DATA");
    assert.equal(body.services[0]?.provider_readiness_status, "verified");
    assert.doesNotMatch(sql, /provider_code|provider_evidence_reference|provider_cost_kobo|customer_price_kobo/);
  });
});

test("non-staff cannot read the activation catalogue", async () => {
  await withServer(createServicePricingRouter(), ordinary, async url => {
    const response = await fetch(url + "/admin/service-activation-catalog");
    assert.equal(response.status, 403);
  });
});

test("Staff cannot view or decide the Admin activation approval queue", async () => {
  let writes = 0;
  const db = {
    query: async () => { writes += 1; return { rows: [] }; },
    transaction: async () => { writes += 1; return { rows: [] }; },
  };
  await withServer(createServicePricingRouter(db as never), staff, async url => {
    const queue = await fetch(url + "/admin/service-activation-requests");
    assert.equal(queue.status, 403);
    const decision = await fetch(url + "/admin/service-activation-requests/00000000-0000-4000-8000-000000000001/decision", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approved", note: "Approved after review" }),
    });
    assert.equal(decision.status, 403);
    assert.equal(writes, 0);
  });
});

test("Staff cannot approve a service activation proposal", async () => {
  await withServer(createServicePricingRouter(), staff, async url => {
    const response = await fetch(url + "/admin/service-catalog/MTN_DATA/approve-activation", { method: "POST" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "insufficient_permission" });
  });
});

test("internal pricing sync requires its secret and filters out services not independently activated", async () => {
  let sql = "";
  const db = { query: async (statement: string) => { sql = statement; return { rows: [{
    service_code: "BVN_VERIFICATION", currency: "NGN", customer_price_kobo: "20000",
    version: 1, approved_at: "2026-12-04T12:00:00.000Z",
  }] }; }, transaction: async () => ({ rows: [] }) };
  await withServer(createInternalServicePricingRouter(db as never, "sync-secret"), undefined, async url => {
    const denied = await fetch(url + "/");
    assert.equal(denied.status, 401);
    const accepted = await fetch(url + "/", { headers: { "x-arftech-pricing-key": "sync-secret" } });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.headers.get("cache-control"), "no-store");
    const body = await accepted.json() as { prices: Array<Record<string, unknown>> };
    assert.deepEqual(body.prices[0], {
      service_code: "BVN_VERIFICATION", currency: "NGN", customer_price_kobo: 20000,
      version: 1, approved_at: "2026-12-04T12:00:00.000Z",
    });
    assert.equal(JSON.stringify(body).includes("provider_cost"), false);
    assert.match(sql, /INNER JOIN digital_service_catalog/);
    assert.match(sql, /s.status = 'approved'/);
    assert.match(sql, /s.provider_readiness_status = 'verified'/);
    assert.match(sql, /c.approved_at IS NOT NULL/);
    assert.match(sql, /c.status = 'approved'/);
    assert.match(sql, /c.category_code = s.category_code/);
    assert.doesNotMatch(sql, /nin_modification_options/);
    assert.doesNotMatch(sql, /NIN_MODIFICATION/);
    assert.ok(sql.includes("ROUND(p.provider_cost_kobo * (1 + p.markup_percent_snapshot / 100.0))::bigint"));
    assert.match(sql, /WHEN p.pricing_mode = 'fixed_override' THEN p.customer_price_kobo/);
    assert.match(sql, /WHEN p.pricing_mode = 'category_markup' THEN/);
  });
});

test("identity markup proposal is independently queued without changing the published markup", async () => {
  let sql = "", values: readonly unknown[] = [];
  const db = {
    query: async (statement: string, params: readonly unknown[] = []) => {
      sql = statement; values = params;
      return { rows: [{ category_code: "BVN_VERIFICATION", markup_percent: "0", proposed_markup_percent: "5", proposed_by: creator.subject }] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-categories/BVN_VERIFICATION/propose-markup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ markupPercent: 5 }),
    });
    assert.equal(response.status, 202);
    assert.match(sql, /proposed_markup_percent=\$2/);
    assert.match(sql, /proposed_by=\$3/);
    assert.doesNotMatch(sql, /SET markup_percent=/);
    assert.deepEqual(values, ["BVN_VERIFICATION", 5, creator.subject]);
  });
});

test("identity markup approval requires a different super-admin", async () => {
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async () => ({ rows: [{ markup_percent: "0", proposed_markup_percent: "5", proposed_by: creator.subject }] }) }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-categories/BVN_VERIFICATION/approve-markup", { method: "POST" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "independent_approval_required" });
  });
});

test("independent super-admin approval publishes identity markup and writes an audit record", async () => {
  const statements: string[] = [];
  const values: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, params = []) => {
        statements.push(sql); values.push([...params]);
        if (sql.includes("SELECT markup_percent, proposed_markup_percent")) {
          return { rows: [{ markup_percent: "0", proposed_markup_percent: "5", proposed_by: creator.subject }] };
        }
        if (sql.includes("SELECT DISTINCT ON")) return { rows: [] };
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + "/admin/service-categories/BVN_VERIFICATION/approve-markup", { method: "POST" });
    assert.equal(response.status, 200);
    const body = await response.json() as { markupPercent: number; status: string };
    assert.equal(body.markupPercent, 5);
    assert.equal(body.status, "approved");
    assert.ok(statements.some(sql => sql.includes("UPDATE digital_service_categories")));
    assert.ok(statements.some(sql => sql.includes("INSERT INTO digital_service_approval_audit")));
    const auditValues = values.find((v, i) => statements[i]?.includes("INSERT INTO digital_service_approval_audit"));
    assert.deepEqual(auditValues, ["BVN_VERIFICATION", creator.subject, approver.subject, "independent", "Independent Super Admin approval of identity service markup"]);
  });
});

test("legacy direct markup publishing cannot bypass identity markup review", async () => {
  let queried = false;
  const db = { query: async () => { queried = true; return { rows: [] }; }, transaction: async () => ({ rows: [] }) };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-categories/BVN_VERIFICATION/markup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ markupPercent: 5 }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "identity_markup_requires_independent_review" });
    assert.equal(queried, false);
  });
});


test("identity supplier-cost publishing resolves its independent 0% category and preserves the submitted supplier cost", async () => {
  const statements: string[] = [];
  const values: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, params = []) => {
        statements.push(sql); values.push([...params]);
        if (sql.includes("SELECT s.service_code, s.category_code, c.markup_percent")) {
          return { rows: [{ service_code: "BVN_VERIFICATION", category_code: "BVN_VERIFICATION", markup_percent: "0" }] };
        }
        if (sql.includes("MAX(version)")) return { rows: [{ next_version: 1 }] };
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/service-pricing/BVN_VERIFICATION/cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 10000 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { providerCostKobo: number; markupPercent: number; customerPriceKobo: number };
    assert.equal(body.providerCostKobo, 10000);
    assert.equal(body.markupPercent, 0);
    assert.equal(body.customerPriceKobo, 10000);
    assert.match(statements[0]!, /JOIN digital_service_categories c ON c.category_code=s.category_code/);
    assert.equal(values.find((v, i) => statements[i]?.includes("INSERT INTO digital_service_price_versions"))?.[2], 10000);
  });
});

test("identity activation stays blocked until the service-specific category and approved price gates pass", async () => {
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("SELECT u.id, m.organisation_id")) return { rows: [{ id: "staff-user", organisation_id: "00000000-0000-4000-8000-000000000001" }] };
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), staff, async url => {
    const response = await fetch(url + "/admin/service-catalog/BVN_VERIFICATION/request-activation", { method: "POST" });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "provider_or_category_not_ready" });
    const gate = statements.find(sql => sql.includes("FROM digital_service_catalog s"));
    assert.ok(gate);
    assert.match(gate!, /JOIN digital_service_categories c ON c.category_code=s.category_code/);
    assert.match(gate!, /c.status='approved' AND c.approved_at IS NOT NULL/);
    assert.match(gate!, /p.service_code=s.service_code AND p.status='approved'/);
  });
});

test("identity customer pricing feed requires approved service, verified provider and its own approved category", async () => {
  let sql = "";
  const db = {
    query: async (statement: string) => {
      sql = statement;
      return { rows: [{ service_code: "BVN_VERIFICATION", currency: "NGN", customer_price_kobo: "10000", version: 1, approved_at: "2026-12-16T12:00:00.000Z" }] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createInternalServicePricingRouter(db as never, "sync-secret"), undefined, async url => {
    const response = await fetch(url + "/", { headers: { "x-arftech-pricing-key": "sync-secret" } });
    assert.equal(response.status, 200);
    const body = await response.json() as { prices: Array<{ service_code: string; customer_price_kobo: number }> };
    assert.equal(body.prices[0]?.service_code, "BVN_VERIFICATION");
    assert.equal(body.prices[0]?.customer_price_kobo, 10000);
    assert.match(sql, /INNER JOIN digital_service_categories c ON c.category_code = s.category_code/);
    assert.match(sql, /s.status = 'approved'/);
    assert.match(sql, /s.provider_code IS NOT NULL AND s.provider_readiness_status = 'verified'/);
    assert.match(sql, /c.status = 'approved' AND c.approved_at IS NOT NULL/);
  });
});


test("NIN modification option pricing endpoints remain restricted to Super Admins", async () => {
  await withServer(createServicePricingRouter(), ordinary, async url => {
    const response = await fetch(url + "/admin/nin-modification-options");
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "insufficient_permission" });
  });
});

test("NIN modification option list derives prices only from an approved independent markup", async () => {
  let sql = "";
  const db = {
    query: async (statement: string) => {
      sql = statement;
      return { rows: [{ option_code: "0141", display_name: "Change of State of Origin", customer_price_kobo: null }] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/nin-modification-options");
    assert.equal(response.status, 200);
    const body = await response.json() as { options: Array<{ option_code: string; customer_price_kobo: number | null }> };
    assert.equal(body.options[0]?.option_code, "0141");
    assert.equal(body.options[0]?.customer_price_kobo, null);
    assert.match(sql, /category_code='NIN_MODIFICATION'/);
    assert.match(sql, /c.status='approved' AND c.approved_at IS NOT NULL/);
    assert.match(sql, /ELSE NULL/);
    assert.match(sql, /FROM nin_modification_options ORDER BY option_code/);
  });
});

test("NIN modification option cost proposal is stored pending with evidence and cannot overwrite another pending review", async () => {
  let sql = "";
  let values: readonly unknown[] = [];
  const db = {
    query: async (statement: string, params: readonly unknown[] = []) => {
      sql = statement; values = params;
      return { rows: [{ option_code: "0141", supplier_cost_status: "pending_review" }] };
    },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/nin-modification-options/0141/propose-cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: 3500000, evidenceReference: "AREWA-DOC-REF-0141" }),
    });
    assert.equal(response.status, 202);
    assert.equal(values[0], "0141");
    assert.equal(values[1], 3500000);
    assert.equal(values[2], "AREWA-DOC-REF-0141");
    assert.equal(values[3], creator.subject);
    assert.match(sql, /supplier_cost_status='pending_review'/);
    assert.match(sql, /supplier_cost_status <> 'pending_review'/);
    assert.match(sql, /proposed_supplier_cost_evidence/);
  });
});

test("NIN modification option cost proposal validates option code, cost and evidence", async () => {
  let queried = false;
  const db = {
    query: async () => { queried = true; return { rows: [] }; },
    transaction: async () => ({ rows: [] }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/nin-modification-options/014/propose-cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerCostKobo: -1, evidenceReference: "x" }),
    });
    assert.equal(response.status, 400);
    assert.equal(queried, false);
  });
});

test("NIN modification option cost cannot be approved by its proposer", async () => {
  let statements = 0;
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async () => { statements++; return { rows: [{ proposed_by: creator.subject }] }; } }),
  };
  await withServer(createServicePricingRouter(db as never), creator, async url => {
    const response = await fetch(url + "/admin/nin-modification-options/0141/approve-cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ approvalReason: "Reviewed supplier evidence and pricing reference." }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "independent_approval_required" });
    assert.equal(statements, 1);
  });
});

test("independent NIN modification option cost approval calculates from its own approved markup and audits publication", async () => {
  const statements: string[] = [];
  const values: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, params = []) => {
        statements.push(sql); values.push([...params]);
        if (sql.includes("SELECT display_name, proposed_supplier_cost_kobo")) {
          return { rows: [{ display_name: "Change of State of Origin", proposed_supplier_cost_kobo: "3500000", proposed_supplier_cost_evidence: "AREWA-DOC-REF-0141", proposed_by: creator.subject }] };
        }
        if (sql.includes("SELECT markup_percent,status,approved_at")) {
          return { rows: [{ markup_percent: "0", status: "approved", approved_at: "2026-12-16T11:00:00.000Z" }] };
        }
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + "/admin/nin-modification-options/0141/approve-cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ approvalReason: "Reviewed supplier evidence and approved the verified cost." }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { optionCode: string; providerCostKobo: number; markupPercent: number; customerPriceKobo: number; status: string };
    assert.deepEqual(body, { optionCode: "0141", providerCostKobo: 3500000, markupPercent: 0, customerPriceKobo: 3500000, status: "published" });
    assert.match(statements[0]!, /FOR UPDATE/);
    assert.match(statements[1]!, /category_code='NIN_MODIFICATION'/);
    assert.match(statements[2]!, /supplier_cost_status='published'/);
    assert.match(statements[3]!, /nin_modification_option_price_audit/);
    assert.equal(values[2]?.[0], "0141");
    assert.equal(values[2]?.[1], 3500000);
    assert.equal(values[2]?.[4], 3500000);
    assert.equal(values[2]?.[5], 0);
    assert.equal(values[3]?.[1], 3500000);
    assert.equal(values[3]?.[2], 3500000);
  });
});

test("NIN modification option cost can be independently approved while customer price remains unpublished without approved markup", async () => {
  const statements: string[] = [];
  const values: unknown[][] = [];
  const db = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, params = []) => {
        statements.push(sql); values.push([...params]);
        if (sql.includes("SELECT display_name, proposed_supplier_cost_kobo")) {
          return { rows: [{ display_name: "Change of State of Origin", proposed_supplier_cost_kobo: "3500000", proposed_supplier_cost_evidence: "AREWA-DOC-REF-0141", proposed_by: creator.subject }] };
        }
        if (sql.includes("SELECT markup_percent,status,approved_at")) {
          return { rows: [{ markup_percent: "0", status: "disabled", approved_at: null }] };
        }
        return { rows: [] };
      } }),
  };
  await withServer(createServicePricingRouter(db as never), approver, async url => {
    const response = await fetch(url + "/admin/nin-modification-options/0141/approve-cost", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ approvalReason: "Verified supplier cost only; markup remains unapproved." }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { customerPriceKobo: number | null; markupPercent: number | null };
    assert.equal(body.customerPriceKobo, null);
    assert.equal(body.markupPercent, null);
    assert.equal(values[2]?.[4], null);
    assert.equal(values[2]?.[5], null);
  });
});
