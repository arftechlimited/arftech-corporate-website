import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [account, script, css] = await Promise.all([
  readFile(new URL("account.html", root), "utf8"),
  readFile(new URL("account-live-20261203a.js", root), "utf8"),
  readFile(new URL("customer-notifications.css", root), "utf8"),
]);

test("signed-in customer dashboard provides a notification bell, inbox and email preference", () => {
  for (const marker of ['id="customer-notification-bell"', 'id="customer-notifications"', 'id="customer-notification-list"', 'id="customer-notifications-enabled"', 'id="customer-notifications-enabled"', 'id="customer-notification-read-all"']) {
    assert.ok(account.includes(marker), "missing " + marker);
  }
  assert.match(account, /customer-notifications\.css\?v=20261222a/);
  assert.match(account, /account-live-20261203a\.js\?v=20261222d/);
});

test("notification inbox uses authenticated customer endpoints and customer-owned read actions", () => {
  for (const path of ["/api/customer/notifications?limit=30", "/api/customer/notifications/preferences", "/api/customer/notifications/read-all"]) {
    assert.ok(script.includes(path), "missing endpoint " + path);
  }
  assert.match(script, /customerRequest\("\/api\/customer\/notifications\/" \+ encodeURIComponent\(item\.id\) \+ "\/read"/);
  assert.match(script, /if \(name === "signed-in"\) void loadCustomerNotifications\(\)/);
  assert.match(script, /loadCustomerWallet\(\), loadCustomerOrders\(\), loadCustomerNotifications\(\)/);
});

test("marketing email preference is explicit, persisted through the API, and can be switched off", () => {
  assert.match(script, /body: \{ marketing_email_opt_in: true, marketing_in_app_opt_in: true \}/);
  assert.match(script, /input\.checked = previous/);
  assert.match(account, /Enable notifications/);
  assert.match(account, /Account and essential service notifications remain available/);
});

test("notification content is rendered as text and action links are restricted to same-origin paths", () => {
  assert.match(script, /title\.textContent = String\(item\.title/);
  assert.match(script, /body\.textContent = String\(item\.body/);
  assert.match(script, /item\.action_url\.startsWith\("\/"\) && !item\.action_url\.startsWith\("\/\/"\)/);
  assert.doesNotMatch(script, /innerHTML\s*=.*item\.(title|body|action_url)/);
});

test("notification inbox has compact mobile and dark-theme styling", () => {
  assert.match(css, /@media\(max-width:520px\)/);
  assert.match(css, /html\[data-arf-theme="dark"\]/);
  assert.match(css, /\.customer-notification-card\.is-unread/);\n  assert.match(css, /\.customer-notifications-section::backdrop/);
});

test("in-app marketing preference is explicit, persisted separately, and can be switched off", () => {
  assert.match(account, /id="customer-notifications"[^>]*aria-labelledby/);
  assert.match(script, /body: \{ marketing_email_opt_in: false, marketing_in_app_opt_in: false \}/);
  assert.match(script, /preferences\.preferences\?\.marketing_push_opt_in === true/);
  assert.match(script, /Promotional notifications are turned off/);
});
