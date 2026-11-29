import test from "node:test";
import assert from "node:assert/strict";
import { DIVISIONS, divisionsVisibleTo } from "./divisions.js";

test("catalogue matches the eight published capability divisions", () => {
  assert.equal(DIVISIONS.length, 8);
  assert.deepEqual(DIVISIONS.map((division) => division.number), [
    "01", "02", "03", "04", "05", "06", "07", "08",
  ]);
  assert.equal(new Set(DIVISIONS.map((division) => division.id)).size, 8);
});

test("division leads only see assigned divisions", () => {
  const visible = divisionsVisibleTo(
    ["artificial-intelligence-automation", "cloud-enterprise-technology"],
    false,
  );
  assert.deepEqual(visible.map((division) => division.number), ["02", "03"]);
});

test("organisation-wide roles can see all divisions", () => {
  assert.equal(divisionsVisibleTo([], true).length, 8);
});
