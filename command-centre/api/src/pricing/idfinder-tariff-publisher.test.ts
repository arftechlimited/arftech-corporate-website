import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { compactVerify } from "jose";
import { createInternalIdFinderTariffPublisherRouter } from "./idfinder-tariff-publisher.js";

const FEED_SECRET = "feed-secret-that-is-long-enough-for-production-tests";
const SIGNING_SECRET = "signing-secret-that-is-long-enough-for-production-tests";
const NOW = Date.UTC(2027, 0, 1, 12, 0, 0);
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);

function operation(operation_code: string) {
  return {
    operation_code,
    display_name: operation_code === "NIN_VERIFICATION" ? "NIN Verification" : "BVN Verification",
    provider_code: "IDFINDER",
    provider_mapping_version: "v1",
    provider_readiness_status: "verified",
    provider_evidence_sha256: HASH_A,
    provider_verified_by: "provider-reviewer",
    provider_verified_at: new Date(NOW).toISOString(),
    supplier_cost_kobo: 10000,
    supplier_cost_evidence_sha256: HASH_B,
    supplier_cost_verified_by: "cost-reviewer",
    supplier_cost_verified_at: new Date(NOW).toISOString(),
    markup_percent: 20,
    markup_approval_status: "approved",
    markup_proposed_by: "price-proposer",
    markup_approved_by: "independent-approver",
    markup_approval_sha256: HASH_C,
    markup_approved_at: new Date(NOW).toISOString(),
    customer_price_kobo: 12000,
    price_version: 1,
    publication_enabled: true,
  };
}
async function withServer(router: express.Router, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use("/api/internal/idfinder-tariffs", router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}
function fakeDatabase(rows = [operation("NIN_VERIFICATION"), operation("BVN_VERIFICATION")]) {
  let storedValues: readonly unknown[] | undefined;
  let transactions = 0;
  const statements: string[] = [];
  const db = {
    query: async () => ({ rows }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => {
      transactions++;
      return work({ query: async (sql, values = []) => {
        statements.push(sql);
        if (sql.includes("SELECT operation_code")) return { rows };
        if (sql.includes("SELECT last_sequence")) return { rows: [{ last_sequence: 7 }] };
        if (sql.includes("UPDATE public.idfinder_tariff_snapshot_sequence")) {
          storedValues = values;
          return { rows: [{ last_sequence: values[0] }] };
        }
        if (sql.includes("INSERT INTO public.idfinder_tariff_operation_audit")) return { rows: [] };
        if (sql.includes("SET LOCAL ROLE arftech_idfinder_tariff_publisher")) return { rows: [] };
        throw new Error("unexpected_sql");
      } });
    },
  };
  return { db, get storedValues() { return storedValues; }, get transactions() { return transactions; }, statements };
}

test("publisher requires its dedicated server-to-server credential", async () => {
  const fake = fakeDatabase();
  await withServer(createInternalIdFinderTariffPublisherRouter(fake.db as never, FEED_SECRET, SIGNING_SECRET, () => NOW), async url => {
    const response = await fetch(url + "/api/internal/idfinder-tariffs");
    assert.equal(response.status, 401);
    assert.equal(fake.transactions, 0);
  });
});

test("publisher refuses missing operations and never advances the sequence", async () => {
  const fake = fakeDatabase([operation("NIN_VERIFICATION")]);
  await withServer(createInternalIdFinderTariffPublisherRouter(fake.db as never, FEED_SECRET, SIGNING_SECRET, () => NOW), async url => {
    const response = await fetch(url + "/api/internal/idfinder-tariffs", { headers: { "x-arftech-idfinder-pricing-key": FEED_SECRET } });
    assert.equal(response.status, 409);
    assert.equal(fake.transactions, 1);
    assert.equal(fake.statements.filter(sql => sql.includes("SET LOCAL ROLE arftech_idfinder_tariff_publisher")).length, 1);
  });
});

test("publisher rejects a tariff that violates the fixed 20 percent formula", async () => {
  const bvn = operation("BVN_VERIFICATION");
  bvn.customer_price_kobo = 11999;
  const fake = fakeDatabase([operation("NIN_VERIFICATION"), bvn]);
  await withServer(createInternalIdFinderTariffPublisherRouter(fake.db as never, FEED_SECRET, SIGNING_SECRET, () => NOW), async url => {
    const response = await fetch(url + "/api/internal/idfinder-tariffs", { headers: { "x-arftech-idfinder-pricing-key": FEED_SECRET } });
    assert.equal(response.status, 409);
    assert.equal(fake.transactions, 1);
    assert.equal(fake.statements.filter(sql => sql.includes("SET LOCAL ROLE arftech_idfinder_tariff_publisher")).length, 1);
  });
});

test("publisher signs both verified operations and advances the sequence atomically", async () => {
  const fake = fakeDatabase();
  await withServer(createInternalIdFinderTariffPublisherRouter(fake.db as never, FEED_SECRET, SIGNING_SECRET, () => NOW), async url => {
    const response = await fetch(url + "/api/internal/idfinder-tariffs", { headers: { "x-arftech-idfinder-pricing-key": FEED_SECRET } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json() as { snapshot: string };
    assert.ok(body.snapshot);
    const verified = await compactVerify(body.snapshot, new TextEncoder().encode(SIGNING_SECRET), { algorithms: ["HS256"] });
    const payload = JSON.parse(new TextDecoder().decode(verified.payload));
    assert.equal(payload.iss, "arftech-command-centre");
    assert.equal(payload.aud, "arftech-platform-idfinder");
    assert.equal(payload.schema, "arftech-idfinder-tariffs-v1");
    assert.equal(payload.sequence, 8);
    assert.deepEqual(Object.keys(payload.tariffs).sort(), ["bvn", "nin"]);
    assert.equal(payload.tariffs.nin.customerPriceKobo, 12000);
    assert.equal(payload.tariffs.bvn.markupPercent, 20);
    assert.equal(fake.transactions, 2);
    assert.equal(fake.statements.filter(sql => sql.includes("SET LOCAL ROLE arftech_idfinder_tariff_publisher")).length, 2);
    assert.equal(fake.statements.filter(sql => sql.includes("INSERT INTO public.idfinder_tariff_operation_audit")).length, 2);
    assert.equal(fake.storedValues?.[0], 8);
    assert.equal(fake.storedValues?.[4], 7);
  });
});
