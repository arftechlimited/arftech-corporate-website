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
  for (const marker of ['id="customer-notification-bell"', 'id="customer-notifications"', 'id="customer-notification-list"', 'id="customer-notifications-enabled"', 'id="customer-notification-read-all"']) {
    assert.ok(account.includes(marker), "missing " + marker);
  }
  assert.match(account, /customer-notifications\.css\?v=20261225-onboarding-2/);
  assert.match(account, /account-live-20261203a\.js\?v=20261225-notification-onboarding-2/);
});

test("notification inbox uses authenticated customer endpoints and customer-owned read actions", () => {
  for (const path of ["/api/customer/notifications?limit=30", "/api/customer/notifications/preferences", "/api/customer/notifications/read-all"]) {
    assert.ok(script.includes(path), "missing endpoint " + path);
  }
  assert.match(script, /customerRequest\("\/api\/customer\/notifications\/" \+ encodeURIComponent\(item\.id\) \+ "\/read"/);
  assert.match(script, /if \(name === "signed-in"\)/);
  assert.match(script, /loadCustomerWallet\(\), loadCustomerOrders\(\), loadCustomerNotifications\(\)/);
});

test("one notification preference is explicit and persisted through the API", () => {
  assert.match(script, /body: { marketing_in_app_opt_in: true }/);
  assert.match(script, /input\.checked = !enabled/);
  assert.match(account, /Enable notifications/);
  assert.match(account, /Important account and transaction notices remain available/);
});

test("notification content is rendered as text and action links are restricted to same-origin paths", () => {
  assert.match(script, /title\.textContent = String\(item\.title/);
  assert.match(script, /body\.textContent = bodyText\.replace/);
  assert.match(script, /item\.action_url\.startsWith\("\/"\) && !item\.action_url\.startsWith\("\/\/"\)/);
  assert.doesNotMatch(script, /innerHTML\s*=.*item\.(title|body|action_url)/);
});

test("notification inbox has compact mobile and dark-theme styling", () => {
  assert.match(css, /@media\(max-width:520px\)/);
  assert.match(css, /html\[data-arf-theme="dark"\]/);
  assert.match(css, /\.customer-notification-card\.is-unread/);
  assert.match(css, /\.customer-notifications-section::backdrop/);
});

test("notification modal and unified opt-out preserve essential account notices", () => {
  assert.match(account, /id="customer-notifications"[^>]*aria-labelledby/);
  assert.match(script, /body: { marketing_in_app_opt_in: false, marketing_push_opt_in: false }/);
  assert.match(script, /async function enableCustomerPushNotifications/);
  assert.match(script, /pushManager\.subscribe/);
  assert.match(script, /Promotional notifications are turned off/);
});


test("homepage and Store open the same notification modal without navigating away", async () => {
  const [home, store, widget] = await Promise.all([
    readFile(new URL("index.html", root), "utf8"),
    readFile(new URL("store.html", root), "utf8"),
    readFile(new URL("customer-notifications-global.js", root), "utf8"),
  ]);
  assert.match(home, /customer-notifications-global\.js/);
  assert.match(store, /customer-notifications-global\.js/);
  assert.match(widget, /dialog\.showModal\(\)/);
  assert.match(widget, /createInternalNeonAuth/);
  assert.match(widget, /data-arf-notification-launcher|dataset\.arfNotificationLauncher/);
  assert.match(widget, /\/api\/customer\/notifications\?limit=30/);
  assert.match(widget, /\/api\/customer\/notifications\/preferences/);
  assert.doesNotMatch(home, /account\.html#customer-notifications/);
});

test("global notification widget preserves a single customer-facing enable switch", async () => {
  const widget = await readFile(new URL("customer-notifications-global.js", root), "utf8");
  assert.match(widget, /Enable notifications/);
  assert.match(widget, /marketing_in_app_opt_in: enabled/);
  assert.match(widget, /enablePush\(permissionRequest\)/);
  assert.match(widget, /disablePush\(\)/);
});

test("notification board removes the introductory sentence and hides the enable prompt after permission is granted", async () => {
  const [homeWidget, accountScript] = await Promise.all([
    readFile(new URL("customer-notifications-global.js", root), "utf8"),
    readFile(new URL("account-live-20261203a.js", root), "utf8"),
  ]);
  assert.doesNotMatch(homeWidget, /Important account updates, new products and offers from ARFTECH/);
  assert.doesNotMatch(account, /Important account updates, new products and offers from ARFTECH/);
  assert.match(homeWidget, /preferencesPanel\.hidden = toggle\.checked && "Notification" in window && Notification\.permission === "granted"/);
  assert.match(accountScript, /preferencePanel\.hidden = enabled\.checked && "Notification" in window && Notification\.permission === "granted"/);
});


test("signed-in public-page customers receive a simple, explicit first-visit notification invitation", async () => {
  const widget = await readFile(new URL("customer-notifications-global.js", root), "utf8");
  const css = await readFile(new URL("customer-notifications.css", root), "utf8");
  assert.match(widget, /maybePromptForNotifications/);
  assert.match(widget, /Never miss an ARFTECH update/);
  assert.match(widget, /Allow notifications/);
  assert.match(widget, /Not now/);
  assert.match(widget, /marketing_in_app_opt_in: true/);
  assert.match(widget, /await enablePush\(permissionRequest\)/);
  assert.match(widget, /Notification\.permission/);
  assert.match(widget, /sessionStorage\.getItem\("arftech-notification-prompt-dismissed"\)/);
  assert.match(css, /\.customer-notification-permission-dialog/);
  assert.match(css, /\.customer-notification-permission-allow/);
});

test("signed-in account dashboard offers the same simple opt-in invitation", async () => {
  const script = await readFile(new URL("account-live-20261203a.js", root), "utf8");
  assert.match(script, /maybePromptForCustomerNotifications/);
  assert.match(script, /Never miss an ARFTECH update/);
  assert.match(script, /Allow notifications/);
  assert.match(script, /Not now/);
  assert.match(script, /marketing_in_app_opt_in: true/);
  assert.match(script, /enableCustomerPushNotifications\(permissionRequest\)/);
});


test("browser notification permission is requested directly in the Allow button gesture before network work", async () => {
  const [globalWidget, accountScript] = await Promise.all([
    readFile(new URL("customer-notifications-global.js", root), "utf8"),
    readFile(new URL("account-live-20261203a.js", root), "utf8"),
  ]);
  assert.match(globalWidget, /function beginNotificationPermissionRequest\(\)[\s\S]*?return Notification\.requestPermission\(\)/);
  assert.match(accountScript, /function beginCustomerNotificationPermissionRequest\(\)[\s\S]*?return Notification\.requestPermission\(\)/);
  const globalAllow = globalWidget.slice(globalWidget.indexOf('allow.addEventListener("click"'), globalWidget.indexOf('actions.append(allow, later)'));
  const accountAllow = accountScript.slice(accountScript.indexOf('allow.addEventListener("click"'), accountScript.indexOf('actions.append(allow, later)'));
  assert.ok(globalAllow.indexOf("beginNotificationPermissionRequest()") < globalAllow.indexOf('request("/api/customer/notifications/preferences"'));
  assert.ok(accountAllow.indexOf("beginCustomerNotificationPermissionRequest()") < accountAllow.indexOf('customerRequest("/api/customer/notifications/preferences"'));
  assert.match(globalWidget, /enablePush\(permissionRequest\)/);
  assert.match(accountScript, /enableCustomerPushNotifications\(permissionRequest\)/);
});
