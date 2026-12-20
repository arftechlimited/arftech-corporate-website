import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../account.html", import.meta.url), "utf8");
const script = await readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8");

test("primary customer identity phone is read-only in the account interface", () => {
  const match = html.match(/<input id="profile-phone"[^>]*>/);
  assert.ok(match);
  assert.match(match[0], /readonly/);
  assert.match(match[0], /aria-readonly="true"/);
  assert.match(html, /cannot be changed here/);
});

test("customer profile updates do not submit the primary identity phone", () => {
  const start = script.indexOf('document.querySelector("#customer-profile-form").addEventListener');
  const end = script.indexOf("let storeOrderOffset", start);
  assert.ok(start >= 0 && end > start);
  const handler = script.slice(start, end);
  assert.doesNotMatch(handler, /phone_number:/);
  assert.match(handler, /country_code:/);
  assert.match(handler, /preferred_currency:/);
});
