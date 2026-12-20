import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const ui = await readFile(new URL("../customer-service-centre-20261204.js", import.meta.url), "utf8");
const account = await readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8");

test("SME Data is clearly marked unavailable during the Arewa migration", () => {
  assert.match(ui, /SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy/);
  assert.match(ui, /Coming soon/);
  assert.doesNotMatch(ui, /Browse approved Regular and SME data plans/);
});

test("opening the Data service no longer triggers the retired SME catalogue request", () => {
  assert.doesNotMatch(ui, /arftech:sme-data-open/);
  assert.doesNotMatch(account, /arftech:sme-data-open/);
  assert.doesNotMatch(ui, /sme-data-network-catalogues/);
});
