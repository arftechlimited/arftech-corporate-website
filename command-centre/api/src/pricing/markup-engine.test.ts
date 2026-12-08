import assert from "node:assert/strict";
import test from "node:test";
import { calculateCustomerPrice } from "./markup-engine.js";

test("percentage markup calculates using basis points and integer kobo", () => {
  assert.deepEqual(calculateCustomerPrice(10_000, { method: "percentage", percentageBps: 500 }), {
    supplierCostKobo: 10_000, markupKobo: 500, customerPriceKobo: 10_500, method: "percentage",
  });
});

test("percentage markup rounds half-kobo upward deterministically", () => {
  assert.equal(calculateCustomerPrice(1, { method: "percentage", percentageBps: 5_000 }).markupKobo, 1);
});

test("fixed markup is added in kobo without floating point arithmetic", () => {
  assert.equal(calculateCustomerPrice(1_500, { method: "fixed", fixedMarkupKobo: 18_500 }).customerPriceKobo, 20_000);
});

test("zero markup preserves supplier cost", () => {
  assert.equal(calculateCustomerPrice(15_000, { method: "percentage", percentageBps: 0 }).customerPriceKobo, 15_000);
  assert.equal(calculateCustomerPrice(15_000, { method: "fixed", fixedMarkupKobo: 0 }).customerPriceKobo, 15_000);
});

test("invalid supplier cost and markup rules are rejected", () => {
  assert.throws(() => calculateCustomerPrice(-1, { method: "fixed", fixedMarkupKobo: 1 }), /invalid_supplier_cost_kobo/);
  assert.throws(() => calculateCustomerPrice(100, { method: "percentage", percentageBps: -1 }), /invalid_percentage_markup/);
  assert.throws(() => calculateCustomerPrice(100, { method: "fixed", fixedMarkupKobo: 1.5 }), /invalid_fixed_markup/);
});

test("prices above the supported upper bound are rejected", () => {
  assert.throws(() => calculateCustomerPrice(100_000_000, { method: "fixed", fixedMarkupKobo: 1 }), /customer_price_out_of_range/);
});
