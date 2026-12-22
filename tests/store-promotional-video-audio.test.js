"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("store-promotions.js", "utf8");

test("Google Drive showcase videos use direct media URLs instead of an audible iframe player", () => {
  assert.match(source, /drive\\.google\\.com\\/uc\\?export=download&id=/);
  assert.doesNotMatch(source, /drive\\.google\\.com\\/file\\/d\\/[^"\\n]*\\/preview/i);
  assert.doesNotMatch(source, /make\\("iframe"\\)/);
});

test("direct and Drive video elements are muted, inline, autoplaying and looping", () => {
  assert.match(source, /v\\.muted\\s*=\\s*true/);
  assert.match(source, /v\\.defaultMuted\\s*=\\s*true/);
  assert.match(source, /v\\.setAttribute\\("muted",""\\)/);
  assert.match(source, /v\\.playsInline\\s*=\\s*true/);
  assert.match(source, /v\\.autoplay\\s*=\\s*true/);
  assert.match(source, /v\\.loop\\s*=\\s*true/);
  assert.match(source, /v\\.controls\\s*=\\s*false/);
  assert.match(source, /v\\.preload\\s*=\\s*"auto"/);
});

test("automatic play call is limited to the native video element", () => {
  assert.match(source, /const v\\s*=\\s*stage\\.querySelector\\("video"\\)/);
  assert.match(source, /v\\.play\\(\\)/);
  assert.doesNotMatch(source, /iframe[^\\n]*\\.play\\(/);
});
