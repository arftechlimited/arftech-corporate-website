import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const account = await readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8");
const html = await readFile(new URL("../account.html", import.meta.url), "utf8");
const activity = await readFile(new URL("../customer-my-activity-20261204.js", import.meta.url), "utf8");

test("customer order cards provide a reference-aware support email", () => {
  assert.match(account, /function appendOrderSupportLink\(card, category, reference\)/);
  assert.match(account, /mailto:info@arftech\.com\.ng\?subject=/);
  assert.match(account, /encodeURIComponent\(body\)/);
  assert.match(account, /appendOrderSupportLink\(card, String\(order\.service_type/);
  assert.match(account, /appendOrderSupportLink\(card, 'store order'/);
});

test("support contact warns customers not to email credentials or identity numbers", () => {
  assert.match(account, /passwords, one-time codes, BVN, NIN/);
  assert.match(html, /Never email your password, one-time code, BVN or NIN/);
  assert.match(html, /Email info@arftech\.com\.ng/);
});


test("customer dashboard omits the requested explanatory copy while preserving support access", () => {
  assert.doesNotMatch(account, /When you make a confirmed purchase or service booking/);
  assert.doesNotMatch(html, /Contact ARFTECH Support and include the order or service reference/);
  assert.doesNotMatch(activity, /Your two latest wallet activities/);
  assert.match(activity, /Recent transactions/);
  assert.match(html, /Email info@arftech\.com\.ng/);
});
