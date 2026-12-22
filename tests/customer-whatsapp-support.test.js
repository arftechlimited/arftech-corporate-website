import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [home, store, homeStyles, storeStyles, storePage] = await Promise.all([
  readFile(new URL("index.html", root), "utf8"),
  readFile(new URL("store.js", root), "utf8"),
  readFile(new URL("styles.css", root), "utf8"),
  readFile(new URL("store.css", root), "utf8"),
  readFile(new URL("store.html", root), "utf8"),
]);

test("homepage exposes the official WhatsApp channel and customer support links", () => {
  assert.match(home, /https:\/\/whatsapp\.com\/channel\/0029VaIrm3j6rsQxPtVo6E3E/);
  assert.match(home, /https:\/\/wa\.me\/message\/EKTTW3QR2TYYC1/);
  assert.match(home, /WhatsApp Channel/);
  assert.match(home, /Customer Support/);
  assert.match(homeStyles, /\.arftech-whatsapp-dock/);
  assert.match(homeStyles, /bottom:calc\(78px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(homeStyles, /font:750 13px/);
  assert.match(homeStyles, /text-decoration:underline/);
  assert.match(homeStyles, /animation:none/);
  assert.match(home, /customer-notifications-global\.js/);
});

test("every published Store product card gets a product-specific WhatsApp support link", () => {
  assert.match(store, /function productWhatsAppSupportUrl\(item\)/);
  assert.match(store, /Product reference: /);
  assert.match(store, /Product link: /);
  assert.match(store, /productWhatsAppSupportUrl\(item\)/);
  assert.match(store, /data-item-id=/);
  assert.match(storeStyles, /\.store-product-whatsapp/);
  assert.match(store, /class=\"store-product-whatsapp\"[^>]*><svg/);
  assert.doesNotMatch(store, /class=\"store-product-whatsapp\"[^>]*>[\\s\\S]*?<span>WhatsApp<\\/span>/);
  assert.match(storePage, /store\.js\?v=20261222-whatsapp-icon-only/);
  assert.match(storePage, /customer-notifications-global\.js/);
});
