import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const account = await readFile(new URL("../account.html", import.meta.url), "utf8");
const script = await readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8");
const css = await readFile(new URL("../customer-order-progress.css", import.meta.url), "utf8");

test("customer Store order cards distinguish payment, stock processing and dispatch", () => {
  assert.match(account, /customer-order-progress\.css\?v=20261225a/);
  assert.match(account, /account-live-20261203a\.js\?v=20261222h-orderrefresh/);
  assert.match(script, /function appendStoreOrderProgress\(card, order\)/);
  assert.match(script, /Payment confirmed/);
  assert.match(script, /Stock confirmation pending/);
  assert.match(script, /Dispatched/);
  assert.match(script, /order\.payment_status/);
  assert.match(script, /order\.stock_commit_status/);
  assert.match(script, /order\.dispatched_at/);
  assert.match(script, /Dispatch is shown only after ARFTECH records dispatch/);
});

test("order progress never labels an order dispatched without a recorded dispatch timestamp", () => {
  assert.match(script, /validDispatchAt \? "Dispatched "/);
  assert.match(script, /done: Boolean\(validDispatchAt\)/);
});

test("order progress layout remains compact and mobile responsive", () => {
  assert.match(css, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:480px\)/);
  assert.match(css, /overflow-wrap:anywhere/);
});

test("customers can refresh order status without losing previously loaded information on failure", () => {
  assert.match(account, /id="orders-refresh"/);
  assert.match(account, /id="orders-refresh-status"/);
  assert.match(account, /aria-live="polite"/);
  assert.match(script, /document\.querySelector\("#orders-refresh"\)\?\.addEventListener\("click"/);
  assert.match(script, /Checking for the latest payment, stock and dispatch updates/);
  assert.match(script, /Your previously loaded order information is still shown/);
  assert.match(script, /Last checked /);
  assert.match(css, /\.account-orders-actions/);
  assert.match(css, /\.account-orders-refresh-status/);
});

test("customer order history shows every loaded record and paginates older orders", () => {
  assert.match(script, /for \(const order of combinedOrders\) \{/);
  assert.doesNotMatch(script, /combinedOrders\.slice\(0,\s*2\)/);
  assert.match(script, /function loadMoreCustomerOrders\(\)/);
  assert.match(script, /\/api\/customer\/orders\?limit=" \+ pageSize \+ "&offset=" \+ storeOrderOffset/);
  assert.match(script, /renderOrders\(orders, true, serviceOrders\)/);
  assert.match(script, /more\.hidden = orders\.length < pageSize/);
  assert.match(script, /orders-more.*addEventListener/);
  assert.match(account, /id="orders-more"/);
});

test("customer Store order cards show the recorded price breakdown", () => {
  assert.match(script, /Items subtotal/);
  assert.match(script, /Discount/);
  assert.match(script, /Delivery/);
  assert.match(script, /Tax/);
  assert.match(script, /account-order-price-breakdown/);
  assert.match(script, /order\.grand_total/);
  assert.match(script, /value !== null && value !== undefined/);
});
