import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("customer PWA remains standalone and portrait oriented", async () => {
  const manifest = JSON.parse(await read("../manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "portrait");
});

test("customer theme supports system, light and dark with explicit contrast rules", async () => {
  const js = await read("../arftech-preferences.js");
  const css = await read("../arftech-preferences.css");
  assert.match(js, /theme:\s*"system"/);
  assert.match(js, /prefers-color-scheme:\s*dark/);
  assert.match(css, /data-arf-theme="light"/);
  assert.match(css, /data-arf-theme="dark"/);
  assert.match(css, /display-mode:\s*standalone/);
  assert.match(css, /pointer:\s*coarse/);
  assert.match(css, /store-product-grid\\{display:grid!important;grid-template-columns:repeat\\(2,minmax\\(0,1fr\\)\\)!important/);
  assert.match(css, /display-mode:standalone/);
});

test("PWA install prompt is restricted to Android and does not change standalone launch", async () => {
  const js = await read("../arftech-pwa-install.js");
  assert.match(js, /const isAndroid = \/android\/i/);
  assert.match(js, /if \(!isAndroid \|\| isStandalone\(\)\) return/);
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
