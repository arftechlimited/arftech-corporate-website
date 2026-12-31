import assert from "node:assert/strict";
import { once } from "node:events";
import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import test from "node:test";
import { createInternalIdFinderPricingRouter } from "./idfinder-pricing-publisher-router.js";

const hash = "b".repeat(64);
const row = {
  operation_code: "NIN_VERIFICATION",
  display_name: "NIN Verification",
  provider_code: "nin",
  provider_mapping_version: "v1",
  supplier_cost_kobo: "12500",
  customer_price_kobo: "15000",
  price_version: "1",
  markup_approved_at: "2026-12-28T10:00:00.000Z",
  markup_approval_sha256: hash,
  supplier_cost_evidence_sha256: hash,
  provider_evidence_sha256: hash,
};

async function withServer(router: express.Router, run: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test_server_address_unavailable");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("dedicated publisher rejects missing or incorrect credentials before database access", async () => {
  let databaseCalls = 0;
  const db = {
    async query<Row = Record<string, unknown>>() { databaseCalls += 1; return { rows: [] as Row[] }; },
    async transaction<T>() { databaseCalls += 1; throw new Error("must_not_run"); }
  };
  await withServer(createInternalIdFinderPricingRouter(db, "dedicated-secret", "not-used"), async base => {
    const response = await fetch(base, { headers: { "x-arftech-idfinder-pricing-key": "wrong" } });
    assert.equal(response.status, 401);
  });
  assert.equal(databaseCalls, 0);
});

test("publisher fails closed when its dedicated signing key is not configured", async () => {
  const db = {
    async query<Row = Record<string, unknown>>() { return { rows: [] as Row[] }; },
    async transaction<T>() { throw new Error("must_not_run"); }
  };
  await withServer(createInternalIdFinderPricingRouter(db, "dedicated-secret", undefined), async base => {
    const response = await fetch(base, { headers: { "x-arftech-idfinder-pricing-key": "dedicated-secret" } });
    assert.equal(response.status, 503);
  });
});

test("publisher persists a signed snapshot and reuses it for unchanged tariff state", async () => {
  const signingSecret = "idfinder-test-signing-secret-32-bytes-minimum";
  let sequence = 6;
  let sequenceUpdates = 0;
  let currentHash: string | null = null;
  let currentJws: string | null = null;
  let currentExpiry: Date | null = null;
  const queryOrder: string[] = [];
  const db = {
    async query<Row = Record<string, unknown>>() { return { rows: [] as Row[] }; },
    async transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>) {
      return work({
        async query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]) {
          if (sql.includes("SELECT last_sequence")) {
            queryOrder.push("sequence-lock");
            return { rows: [{
              last_sequence: String(sequence),
              current_tariff_hash: currentHash,
              current_compact_jws: currentJws,
              current_snapshot_expires_at: currentExpiry,
            }] as Row[] };
          }
          if (sql.includes("SELECT operation_code")) {
            queryOrder.push("tariff-read");
            assert.match(sql, /CEIL\\(supplier_cost_kobo::numeric \\* 120 \\/ 100\\)::bigint/,
              "20% customer pricing must use exact NUMERIC arithmetic, not floating point");
            assert.doesNotMatch(sql, /FOR SHARE|FOR UPDATE/i, "tariff evidence reads must remain compatible with the SELECT-only publisher role");
            return { rows: [row] as Row[] };
          }
          if (sql.includes("UPDATE idfinder_tariff_snapshot_sequence")) {
            sequenceUpdates += 1;
            sequence = Number(values?.[0]);
            currentHash = String(values?.[1]);
            currentJws = String(values?.[2]);
            currentExpiry = new Date(Number(values?.[3]) * 1000);
            return { rows: [{ last_sequence: sequence }] as Row[] };
          }
          throw new Error("unexpected_query");
        }
      });
    }
  };
  await withServer(createInternalIdFinderPricingRouter(db, "dedicated-secret", signingSecret), async base => {
    const headers = { "x-arftech-idfinder-pricing-key": "dedicated-secret" };
    const first = await fetch(base, { headers });
    assert.equal(first.status, 200);
    const firstBody = await first.json() as { snapshot: string };
    const [header, payload, signature] = firstBody.snapshot.split(".");
    assert.ok(header && payload && signature);
    const expected = createHmac("sha256", signingSecret).update(`${header}.${payload}`).digest();
    const actual = Buffer.from(signature, "base64url");
    assert.equal(actual.length, expected.length);
    assert.equal(timingSafeEqual(actual, expected), true);
    assert.equal(JSON.parse(Buffer.from(header, "base64url").toString("utf8")).alg, "HS256");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    assert.equal(claims.sequence, 7);
    assert.deepEqual(Object.keys(claims.tariffs), ["nin"]);
    assert.equal(claims.tariffs.nin.operationCode, "NIN_VERIFICATION");

    const second = await fetch(base, { headers });
    assert.equal(second.status, 200);
    const secondBody = await second.json() as { snapshot: string };
    assert.equal(secondBody.snapshot, firstBody.snapshot);
  });
  assert.equal(sequenceUpdates, 1);
  assert.deepEqual(queryOrder.slice(0, 2), ["sequence-lock", "tariff-read"]);
});

test("publisher rejects bigint tariff values that JavaScript cannot represent exactly", async () => {
  let sequenceUpdates = 0;
  const unsafeRow = { ...row, supplier_cost_kobo: "9007199254740993" };
  const db = {
    async query<Row = Record<string, unknown>>() { return { rows: [] as Row[] }; },
    async transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>) {
      return work({
        async query<Row = Record<string, unknown>>(sql: string) {
          if (sql.includes("SELECT last_sequence")) return { rows: [{
            last_sequence: "6", current_tariff_hash: null, current_compact_jws: null,
            current_snapshot_expires_at: null,
          }] as Row[] };
          if (sql.includes("SELECT operation_code")) return { rows: [unsafeRow] as Row[] };
          if (sql.includes("UPDATE idfinder_tariff_snapshot_sequence")) sequenceUpdates += 1;
          throw new Error("unexpected_query");
        }
      });
    }
  };
  await withServer(createInternalIdFinderPricingRouter(db, "dedicated-secret", "idfinder-test-signing-secret-32-bytes-minimum"), async base => {
    const response = await fetch(base, { headers: { "x-arftech-idfinder-pricing-key": "dedicated-secret" } });
    assert.equal(response.status, 503);
  });
  assert.equal(sequenceUpdates, 0);
});

test("publisher rejects fractional tariff integers instead of rounding them", async () => {
  const invalidRow = { ...row, price_version: "1.5" };
  const db = {
    async query<Row = Record<string, unknown>>() { return { rows: [] as Row[] }; },
    async transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>) {
      return work({
        async query<Row = Record<string, unknown>>(sql: string) {
          if (sql.includes("SELECT last_sequence")) return { rows: [{
            last_sequence: "6", current_tariff_hash: null, current_compact_jws: null,
            current_snapshot_expires_at: null,
          }] as Row[] };
          if (sql.includes("SELECT operation_code")) return { rows: [invalidRow] as Row[] };
          throw new Error("unexpected_query");
        }
      });
    }
  };
  await withServer(createInternalIdFinderPricingRouter(db, "dedicated-secret", "idfinder-test-signing-secret-32-bytes-minimum"), async base => {
    const response = await fetch(base, { headers: { "x-arftech-idfinder-pricing-key": "dedicated-secret" } });
    assert.equal(response.status, 503);
  });
});

test("publisher returns unavailable and does not allocate a sequence without approved rows", async () => {
  let sequenceUpdates = 0;
  const db = {
    async query<Row = Record<string, unknown>>() { return { rows: [] as Row[] }; },
    async transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>) {
      return work({
        async query<Row = Record<string, unknown>>(sql: string) {
          if (sql.includes("SELECT operation_code")) return { rows: [] as Row[] };
          if (sql.includes("UPDATE idfinder_tariff_snapshot_sequence")) sequenceUpdates += 1;
          return { rows: [] as Row[] };
        }
      });
    }
  };
  const signingSecret = "idfinder-test-signing-secret-32-bytes-minimum";
  await withServer(createInternalIdFinderPricingRouter(db, "dedicated-secret", signingSecret), async base => {
    const response = await fetch(base, { headers: { "x-arftech-idfinder-pricing-key": "dedicated-secret" } });
    assert.equal(response.status, 503);
  });
  assert.equal(sequenceUpdates, 0);
});
