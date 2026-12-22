"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("store-promotions.js", "utf8");

test("Google Drive showcase videos do not request autoplay", () => {
  assert.match(source, /drive\.google\.com\/file\/d\/.*\/preview\?mute=1/);
  assert.doesNotMatch(source, /preview\?[^"'\n]*autoplay=1/i);
  assert.match(source, /frame\.allow\s*=\s*"fullscreen"/);
  assert.doesNotMatch(source, /frame\.allow\s*=\s*"[^"]*autoplay/i);
});

test("direct video elements are muted before playback", () => {
  assert.match(source, /v\.muted\s*=\s*true/);
  assert.match(source, /v\.defaultMuted\s*=\s*true/);
  assert.match(source, /v\.playsInline\s*=\s*true/);
  assert.match(source, /v\.autoplay\s*=\s*true/);
});

test("automatic play call is limited to the native video element", () => {
  assert.match(source, /const v\s*=\s*stage\.querySelector\("video"\)/);
  assert.match(source, /v\.play\(\)/);
  assert.doesNotMatch(source, /iframe[^\n]*\.play\(/);
});
