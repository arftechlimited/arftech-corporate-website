import test from "node:test";
import assert from "node:assert/strict";
import { calculateSellingPrice } from "./routes.js";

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
