import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { deriveIdFinderPricingSecrets } from "./idfinder-pricing-secrets.js";

test("derives purpose-separated ID Finder publisher secrets matching the Platform Worker", () => {
  const root = "test-pricing-root-secret-value-with-at-least-32-characters";
  const result = deriveIdFinderPricingSecrets(root);
  assert.ok(result);
  assert.equal(
    result.syncSecret,
    createHmac("sha256", root).update("arftech:idfinder:pricing-feed-auth:v1").digest("hex"),
  );
  assert.equal(
    result.signingSecret,
    createHmac("sha256", root).update("arftech:idfinder:tariff-signing:v1").digest("hex"),
  );
  assert.notEqual(result.syncSecret, result.signingSecret);
});

test("fails closed when the pricing root is missing or too short", () => {
  assert.equal(deriveIdFinderPricingSecrets(undefined), null);
  assert.equal(deriveIdFinderPricingSecrets("short"), null);
});
