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

test("catalogue renderer gates checkout by confirmed price and available stock", () => {
  assert.match(store, /!hasPrice \\|\\| stockQuantity < 1/);
  assert.match(store, /data-checkout-stock=/);
  assert.match(store, /data-checkout-price=/);
});

test("checkout UI has no self-triggering product mutation observer", () => {
  assert.doesNotMatch(checkout, /MutationObserver/);
  assert.doesNotMatch(checkout, /button\\.textContent\\s*=/);
  assert.doesNotMatch(checkout, /button\\.disabled\\s*=/);
});

test("checkout UI does not submit orders or initiate payment requests", () => {
  assert.doesNotMatch(checkout, /fetch\s*\(/);
  assert.doesNotMatch(checkout, /XMLHttpRequest/);
  assert.match(checkout, /Guest Paystack payment is not active yet/);
});
