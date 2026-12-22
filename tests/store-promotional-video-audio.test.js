"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("store-promotions.js", "utf8");

test("Google Drive showcase videos use direct media URLs instead of an audible iframe player", () => {
  assert.ok(source.includes('drive.google.com/uc?export=download&id='));
  assert.ok(!source.includes('/preview?mute=1'));
  assert.ok(!source.includes('make("iframe")'));
});

test("Drive video elements are muted, inline, autoplaying and looping", () => {
  assert.ok(source.includes('v.muted=true'));
  assert.ok(source.includes('v.defaultMuted=true'));
  assert.ok(source.includes('v.setAttribute("muted","")'));
  assert.ok(source.includes('v.playsInline=true'));
  assert.ok(source.includes('v.autoplay=true'));
  assert.ok(source.includes('v.loop=true'));
  assert.ok(source.includes('v.controls=false'));
  assert.ok(source.includes('v.preload="auto"'));
});

test("automatic play call is limited to the native video element", () => {
  assert.ok(source.includes('stage.querySelector("video")'));
  assert.ok(source.includes('v.play()'));
});
