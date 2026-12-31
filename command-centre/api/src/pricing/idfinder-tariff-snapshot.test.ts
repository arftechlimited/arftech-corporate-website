import assert from "node:assert/strict";
import test from "node:test";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createSignedIdFinderTariffSnapshot } from "./idfinder-tariff-snapshot.js";

const signingSecret = "idfinder-test-signing-secret-32-bytes-minimum";
const hash = "a".repeat(64);
const row = {
  operationCode: "NIN_VERIFICATION",
  displayName: "NIN Verification",
  providerCode: "nin",
  providerMappingVersion: "v1",
  supplierCostKobo: 12500,
  customerPriceKobo: 15000,
  priceVersion: 3,
  approvedAt: "2026-12-28T10:00:00.000Z",
  approvalEvidenceHash: hash,
  supplierCostEvidenceHash: hash,
  providerReadinessEvidenceHash: hash,
};

function verifyCompact(compact: string): Record<string, unknown> {
  const [header, payload, signature, extra] = compact.split(".");
  assert.ok(header && payload && signature && !extra);
  const expected = createHmac("sha256", signingSecret).update(`${header}.${payload}`).digest();
  const actual = Buffer.from(signature, "base64url");
  assert.equal(actual.length, expected.length);
  assert.equal(timingSafeEqual(actual, expected), true);
  assert.equal(JSON.parse(Buffer.from(header, "base64url").toString("utf8")).alg, "HS256");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
}

test("signs an evidence-backed ID Finder tariff snapshot with HS256", () => {
  const result = createSignedIdFinderTariffSnapshot([row], {
    signingSecret, sequence: 1, now: 1_798_450_000, ttlSeconds: 3600,
    snapshotId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  });
  const payload = verifyCompact(result.compactJws);
  assert.equal(payload.iss, "arftech-command-centre");
  assert.equal(payload.aud, "arftech-platform-idfinder");
  assert.equal(payload.sequence, 1);
  assert.equal(payload.exp, 1_798_453_600);
  assert.deepEqual(Object.keys(payload.tariffs as object), ["nin"]);
  assert.equal((payload.tariffs as Record<string, { operationCode: string }>).nin?.operationCode, "NIN_VERIFICATION");
});

test("rejects unsupported service operations rather than guessing provider mappings", () => {
  assert.throws(() => createSignedIdFinderTariffSnapshot([{ ...row, operationCode: "PHONE" }], {
    signingSecret, sequence: 1,
  }), /not_allowlisted/);
});

test("rejects a customer price that does not match the exact 20 percent formula", () => {
  assert.throws(() => createSignedIdFinderTariffSnapshot([{ ...row, customerPriceKobo: 14999 }], {
    signingSecret, sequence: 1,
  }), /price_mismatch/);
});

test("calculates the 20 percent ceiling exactly for large safe-integer kobo values", () => {
  const supplierCostKobo = 7505999378850826;
  const customerPriceKobo = 9007199254620992;
  const result = createSignedIdFinderTariffSnapshot([{
    ...row, supplierCostKobo, customerPriceKobo,
  }], { signingSecret, sequence: 2 });
  const payload = verifyCompact(result.compactJws);
  const tariffs = payload.tariffs as Record<string, { supplierCostKobo: number; customerPriceKobo: number }>;
  assert.equal(tariffs.nin?.supplierCostKobo, supplierCostKobo);
  assert.equal(tariffs.nin?.customerPriceKobo, customerPriceKobo);
});

test("rejects missing evidence, duplicate operations and invalid sequence", () => {
  assert.throws(() => createSignedIdFinderTariffSnapshot([{ ...row, approvalEvidenceHash: "missing" }], {
    signingSecret, sequence: 1,
  }), /evidence_hash_required/);
  assert.throws(() => createSignedIdFinderTariffSnapshot([row, row], {
    signingSecret, sequence: 1,
  }), /duplicate_idfinder_operation/);
  assert.throws(() => createSignedIdFinderTariffSnapshot([row], {
    signingSecret, sequence: 0,
  }), /sequence/);
});

test("rejects empty snapshots and lifetimes beyond 24 hours", () => {
  assert.throws(() => createSignedIdFinderTariffSnapshot([], { signingSecret, sequence: 1 }), /unavailable/);
  assert.throws(() => createSignedIdFinderTariffSnapshot([row], {
    signingSecret, sequence: 1, ttlSeconds: 86401,
  }), /lifetime/);
});

test("fails closed without a signing secret", () => {
  assert.throws(() => createSignedIdFinderTariffSnapshot([row], {
    signingSecret: "", sequence: 1,
  }), /signing_key_unavailable/);
});
