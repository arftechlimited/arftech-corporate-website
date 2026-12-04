import test from "node:test";
import assert from "node:assert/strict";
import { calculateSellingPrice, toPrivateServicePrice } from "./routes.js";

test("fixed markup adds a fixed kobo amount to provider cost", () => {
  assert.equal(calculateSellingPrice(7000, "fixed", 13000), 20000);
  assert.equal(calculateSellingPrice(10000, "fixed", 15000), 25000);
});
test("percentage markup uses basis points", () => {
  assert.equal(calculateSellingPrice(10000, "percentage", 1500), 11500);
});
test("manual mode requires an explicit safe integer selling price", () => {
  assert.equal(calculateSellingPrice(7000, "manual", 0, 20000), 20000);
  assert.throws(() => calculateSellingPrice(7000, "manual", 0), /manual_selling_price_required/);
});
test("rejects arithmetic overflow", () => {
  assert.throws(() => calculateSellingPrice(Number.MAX_SAFE_INTEGER, "fixed", 1), /price_out_of_range/);
});

test("private service price projection exposes only approved selling-price fields", () => {
  const projected = toPrivateServicePrice({
    item_key: "nin-verification",
    selling_price_minor: "25000",
    currency: "NGN",
    updated_at: "2026-12-04T00:00:00.000Z",
    provider_cost_minor: "10000",
    markup_type: "fixed",
    markup_value: "15000",
  });
  assert.deepEqual(projected, {
    itemKey: "nin-verification",
    sellingPriceMinor: 25000,
    currency: "NGN",
    updatedAt: "2026-12-04T00:00:00.000Z",
  });
  assert.equal(JSON.stringify(projected).includes("provider_cost"), false);
  assert.equal(JSON.stringify(projected).includes("markup"), false);
});
test("private service price projection rejects invalid, zero, and non-NGN prices", () => {
  assert.equal(toPrivateServicePrice({ item_key: "x", selling_price_minor: "NaN", currency: "NGN" }), null);
  assert.equal(toPrivateServicePrice({ item_key: "x", selling_price_minor: 0, currency: "NGN" }), null);
  assert.equal(toPrivateServicePrice({ item_key: "x", selling_price_minor: 100, currency: "USD" }), null);
});
