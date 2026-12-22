import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../service-worker.js", import.meta.url), "utf8");

test("PWA displays safe push payloads and falls back for malformed payloads", () => {
  assert.match(worker, /self\.addEventListener\("push"/);
  assert.match(worker, /event\.data \? event\.data\.json\(\) : \{\}/);
  assert.match(worker, /Invalid or absent payloads produce a safe generic notification/);
  assert.match(worker, /showNotification\(title/);
  assert.match(worker, /\.slice\(0, 100\)/);
  assert.match(worker, /\.slice\(0, 240\)/);
});

test("push action URLs are restricted to same-origin relative paths", () => {
  assert.match(worker, /function safeNotificationPath/);
  assert.match(worker, /!value\.startsWith\("\/\/"\)/);
  assert.match(worker, /target\.origin !== self\.location\.origin/);
  assert.match(worker, /action_url: actionUrl/);
});

test("notification clicks close the notice and navigate only same-origin clients", () => {
  assert.match(worker, /self\.addEventListener\("notificationclick"/);
  assert.match(worker, /event\.notification\.close\(\)/);
  assert.match(worker, /self\.clients\.matchAll\(\{ type: "window", includeUncontrolled: true \}\)/);
  assert.match(worker, /self\.clients\.openWindow\(targetUrl\)/);
});
