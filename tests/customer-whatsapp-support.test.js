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
  assert.match(homeStyles, /\.arftech-whatsapp-dock/);\n  assert.match(homeStyles, /\.home-notification-link/);\n  assert.match(home, /account\.html#customer-notifications/);\n  assert.match(homeStyles, /max-width:calc\(100vw - 150px\)/);
});

test("every published Store product card gets a product-specific WhatsApp support link", () => {
  assert.match(store, /function productWhatsAppSupportUrl\(item\)/);
  assert.match(store, /Product reference: /);
  assert.match(store, /Product link: /);
  assert.match(store, /productWhatsAppSupportUrl\(item\)/);
  assert.match(store, /data-item-id=/);
  assert.match(storeStyles, /\.store-product-whatsapp/);
  assert.match(storePage, /store\.js\?v=20261222-whatsapp-support/);
});
