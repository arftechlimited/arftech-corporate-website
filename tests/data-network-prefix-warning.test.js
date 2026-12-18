import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getDataNetworkPrefixWarning } from "../data-network-prefix-warning.js";

test("warns when a common prefix allocation differs from the selected network", () => {
  assert.deepEqual(
    getDataNetworkPrefixWarning({ networkKey: "airtel-data", mobile: "08031234567" }),
    { prefix: "0803", hintedNetwork: "MTN", selectedNetwork: "Airtel" },
  );
});

test("does not warn when the common prefix allocation matches the selected network", () => {
  assert.equal(
    getDataNetworkPrefixWarning({ networkKey: "mtn-data", mobile: "08031234567" }),
    null,
  );
});

test("does not treat unknown prefixes as carrier evidence", () => {
  assert.equal(
    getDataNetworkPrefixWarning({ networkKey: "mtn-data", mobile: "07001234567" }),
    null,
  );
});

test("does not produce a warning for invalid phone numbers or unknown networks", () => {
  assert.equal(getDataNetworkPrefixWarning({ networkKey: "mtn-data", mobile: "123" }), null);
  assert.equal(getDataNetworkPrefixWarning({ networkKey: "other", mobile: "08031234567" }), null);
});

test("recognizes common prefix hints for each Nigerian network", () => {
  assert.equal(getDataNetworkPrefixWarning({ networkKey: "mtn-data", mobile: "08021234567" })?.hintedNetwork, "Airtel");
  assert.equal(getDataNetworkPrefixWarning({ networkKey: "mtn-data", mobile: "08051234567" })?.hintedNetwork, "Glo");
  assert.equal(getDataNetworkPrefixWarning({ networkKey: "mtn-data", mobile: "08091234567" })?.hintedNetwork, "9mobile");
});

test("purchase dialog contains the warning and acknowledgement controls used by the confirmation handler", async () => {
  const source = await readFile(new URL("../account-data-experience.js", import.meta.url), "utf8");
  assert.match(source, /data-network-warning hidden role="alert"/);
  assert.match(source, /data-network-ack hidden/);
  assert.match(source, /data-network-ack-checkbox/);
  assert.match(source, /data-network-ack-copy/);
});
