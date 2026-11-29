import test from "node:test";
import assert from "node:assert/strict";
import { CreateProjectSchema, ProjectListSchema } from "./contracts.js";

test("project creation validates dates and safe reference codes", () => {
  const valid = CreateProjectSchema.safeParse({
    referenceCode: "ARF-2026-001",
    divisionId: "software-engineering-digital-platforms",
    title: "Corporate platform",
    startDate: "2026-11-01",
    targetDate: "2026-12-01",
  });
  assert.equal(valid.success, true);
  const invalidDates = CreateProjectSchema.safeParse({
    referenceCode: "ARF-2026-002",
    divisionId: "software-engineering-digital-platforms",
    title: "Invalid schedule",
    startDate: "2026-12-02",
    targetDate: "2026-12-01",
  });
  assert.equal(invalidDates.success, false);
  assert.equal(CreateProjectSchema.safeParse({
    referenceCode: "ARF 001",
    divisionId: "software-engineering-digital-platforms",
    title: "Invalid reference",
  }).success, false);
});

test("project lists reject malformed or excessive provider data", () => {
  assert.equal(ProjectListSchema.safeParse([]).success, true);
  assert.equal(ProjectListSchema.safeParse([{ id: "not-a-uuid" }]).success, false);
});
