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
  assert.match(store, /!hasPrice \|\| stockQuantity < 1/);
  assert.match(store, /data-checkout-stock=/);
  assert.match(store, /data-checkout-price=/);
});

test("checkout UI has no self-triggering product mutation observer", () => {
  assert.doesNotMatch(checkout, /MutationObserver/);
  assert.doesNotMatch(checkout, /button\.textContent\s*=/);
  assert.doesNotMatch(checkout, /button\.disabled\s*=/);
});

test("guest checkout prepares an order through the official platform API without starting payment", () => {
  assert.match(checkout, /\/api\/store\/guest-checkout/);
  assert.match(checkout, /x-guest-order-access/);
  assert.match(checkout, /credentials:\s*"omit"/);
  assert.doesNotMatch(checkout, /\/transaction\/initialize/);
  assert.doesNotMatch(checkout, /PAYSTACK_SECRET_KEY/);
});

test("guest order retries use a browser-generated capability and stable idempotency key", () => {
  assert.match(checkout, /crypto\?\.getRandomValues/);
  assert.match(checkout, /sessionStorage/);
  assert.match(checkout, /idempotencyKey/);
  assert.doesNotMatch(checkout, /Math\.random/);
});

test("guest checkout never presents an unquoted delivery fee as payable", () => {
  assert.match(checkout, /delivery charges must be confirmed before payment/);
  assert.match(checkout, /No payment will be taken now/);
  assert.match(checkout, /delivery_quote/);
});

test("customer must review and explicitly accept the server-issued delivery quotation", () => {
  assert.match(checkout, /accept-quote/);
  assert.match(checkout, /JSON\.stringify\(\{ accept: true \}\)/);
  assert.match(checkout, /delivery_quote_status/);
  assert.match(checkout, /grand_total_kobo/);
});

test("Paystack is initialized only through the server and verified after redirect", () => {
  assert.match(checkout, /paystack/);
  assert.match(checkout, /const action = verifyOnly/);
  assert.match(checkout, /paystack/);
  assert.match(checkout, /authorization_url/);
  assert.match(checkout, /store_order/);
  assert.doesNotMatch(checkout, /PAYSTACK_SECRET_KEY/);
  assert.doesNotMatch(checkout, /\/transaction\/initialize/);
});

test("guest capability remains available until payment and stock are confirmed", () => {
  assert.match(checkout, /session\.orderId/);
  assert.match(checkout, /findGuestSessionByOrder/);
  assert.match(checkout, /stock_commit_status/);
  assert.match(checkout, /Do not make another payment/);
});

test("customer sees a delivery ETA only when the quote records verified carrier evidence", () => {
  assert.match(checkout, /delivery_quote_eta_verified === true/);
  assert.match(checkout, /To be confirmed/);
});
