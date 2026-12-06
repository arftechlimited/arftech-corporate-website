import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [store, checkout] = await Promise.all([
  readFile(new URL("../store.js", import.meta.url), "utf8"),
  readFile(new URL("../store-checkout-ui.js", import.meta.url), "utf8"),
]);

test("product checkout buttons carry server-catalogue price and stock metadata", () => {
  assert.match(store, /data-checkout-price=/);
  assert.match(store, /data-checkout-stock=/);
  assert.match(store, /!hasPrice \|\| stockQuantity < 1/);
});

test("checkout UI disables products without a confirmed price or available stock", () => {
  assert.match(checkout, /Number\(button\.dataset\.checkoutPrice\)/);
  assert.match(checkout, /Number\(button\.dataset\.checkoutStock\)/);
  assert.match(checkout, /const available = hasPrice && hasStock/);
  assert.match(checkout, /button\.disabled = !available/);
  assert.doesNotMatch(checkout, /button\.disabled = false/);
});

test("checkout UI does not submit orders or initiate payment requests", () => {
  assert.doesNotMatch(checkout, /fetch\s*\(/);
  assert.doesNotMatch(checkout, /XMLHttpRequest/);
  assert.match(checkout, /Guest Paystack payment is not active yet/);
});
