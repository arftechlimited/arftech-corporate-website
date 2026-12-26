import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("customer PWA remains standalone and portrait oriented", async () => {
  const manifest = JSON.parse(await read("../manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "portrait");
  assert.deepEqual(manifest.display_override, ["standalone"]);
});

test("customer theme defaults to System, follows the device preference, and supports explicit Light or Dark with contrast rules", async () => {
  const js = await read("../arftech-preferences.js");
  const css = await read("../arftech-preferences.css");
  assert.match(js, /theme:\s*"system"/);
  assert.match(js, /preferences\.theme === "system" && systemPrefersDark/);
  assert.match(js, /prefers-color-scheme/);
  assert.match(js, /data-theme-option="system"/);
  assert.match(js, /systemThemeQuery\.addEventListener\("change", syncSystemTheme\)/);
  assert.match(css, /data-arf-theme="light"/);
  assert.match(css, /data-arf-theme="dark"/);
  assert.match(css, /display-mode:\s*standalone/);
  assert.match(css, /pointer:\s*coarse/);
  assert.ok(css.includes(".store-product-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important"));
  assert.ok(css.includes(".us-category-grid,.service-centre-grid,.detail-grid"));
});

test("PWA install prompt is restricted to Android and does not change standalone launch", async () => {
  const js = await read("../arftech-pwa-install.js");
  assert.match(js, /const isAndroid = \/android\/i/);
  assert.match(js, /if \(!isAndroid\) return/);
  assert.match(js, /dataset\.arftechAppMode = "mobile"/);
  assert.match(js, /account\|store\|customer-dashboard-live/);
  assert.match(js, /manifest\.rel = "manifest"/);
  assert.match(js, /if \(standalone\) return/);
  assert.match(js, /serviceWorker\.register\("\/service-worker\.js"/);
});

test("Command Centre has a system/light/dark theme control and touch layout", async () => {
  const js = await read("../command-centre/web/theme-standard.js");
  const css = await read("../command-centre/web/styles.css");
  assert.match(js, /"system", "light", "dark"/);
  assert.match(css, /data-arf-theme="light"/);
  assert.match(css, /@media\(pointer:coarse\)/);
});

test("customer and Command Centre browser theme-colour metadata follows the active theme", async () => {
  const customer = await read("../arftech-preferences.js");
  const commandCentre = await read("../command-centre/web/theme-standard.js");
  assert.match(customer, /themeColor\.content = dark \? "#0b120e" : "#f5f8f5"/);
  assert.match(commandCentre, /themeColor\.content = dark \? "#101412" : "#f3f6f4"/);
});

test("offline fallback caches only a static notice and never caches customer or payment data", async () => {
  const worker = await read("../service-worker.js");
  const offline = await read("../offline.html");
  assert.match(worker, /await cache\.add\(OFFLINE_PAGE\)/);
  assert.match(worker, /request\.mode === "navigate"/);
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /caches\.match\(OFFLINE_PAGE\)/);
  assert.match(worker, /STATIC_DESTINATIONS = new Set\(\["style", "script", "image", "font"\]\)/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /MAX_ASSET_ENTRIES = 80/);
  assert.match(worker, /explicitlyPrivate/);
  assert.match(worker, /variesByCookie/);
  assert.match(worker, /publicImagePath/);
  assert.match(worker, /ASSET_TIMEOUT_MS = 3500/);
  assert.match(worker, /await cache\.put\(request, response\.clone\(\)\)/);
  assert.match(offline, /Your wallet, orders and transactions have not been changed/);
});

test("installed Android app reinforces device viewport and checks for service-worker updates", async () => {
  const js = await read("../arftech-pwa-install.js");
  assert.match(js, /dataset\.arftechAppMode = "mobile"/);
  assert.match(js, /width=device-width, initial-scale=1, viewport-fit=cover/);
  assert.match(js, /registration\.update\(\)/);
});

test("desktop website pages do not expose an installable PWA manifest", async () => {
  const pages = await Promise.all(["../index.html", "../account.html", "../store.html", "../unique-services.html", "../services.html", "../about.html", "../approach.html", "../contact.html", "../privacy.html", "../customer-dashboard-live.html"].map(read));
  assert.ok(pages.every((page) => !page.includes('rel="manifest" href="/manifest.webmanifest"')));
});


test("customer app forces a phone-width layout at every viewport width", async () => {
  const mobile = await read("../arftech-pwa-mobile.css");
  const account = await read("../account.html");
  const store = await read("../store.html");
  assert.match(mobile, /max-width: 520px/);
  assert.match(mobile, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(mobile, /safe-area-inset-bottom/);
  assert.match(account, /arftech-pwa-mobile\.css/);
  assert.match(store, /arftech-pwa-mobile\.css/);
});

test("PWA static asset fallback is bounded and does not intercept transaction APIs", async () => {
  const worker = await read("../service-worker.js");
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /request\.mode === "navigate"/);
  assert.match(worker, /STATIC_DESTINATIONS\.has\(request\.destination\)/);
  assert.match(worker, /fetch\(request, \{ signal: controller\.signal \}\)/);
});

test("connectivity feedback never automatically retries customer transactions", async () => {
  const js = await read("../arftech-pwa-install.js");
  const css = await read("../arftech-pwa-mobile.css");
  assert.match(js, /Purchases are not queued or retried automatically/);
  assert.match(js, /Check your order status before retrying any transaction/);
  assert.match(css, /\.arf-pwa-network-notice/);
});

test("customer app mobile mode is present before the first page paint", async () => {
  const account = await read("../account.html");
  const store = await read("../store.html");
  assert.match(account, /data-arftech-app-mode="mobile"/);
  assert.match(store, /data-arftech-app-mode="mobile"/);
});

test("fixed install and preference controls stay inside the centred mobile app frame", async () => {
  const mobile = await read("../arftech-pwa-mobile.css");
  assert.ok(mobile.includes("100vw - min(100vw, 520px)"));
  assert.match(mobile, /\.arf-pwa-install-button/);
  assert.match(mobile, /\.arftech-preferences/);
});
