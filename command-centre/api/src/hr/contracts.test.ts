import test from "node:test";
import assert from "node:assert/strict";
import { CreateStaffProfileSchema, CreateLeaveRequestSchema, EmploymentStatusSchema } from "./contracts.js";

test("staff profile requires an existing identity, division, employee code and start date", () => {
  assert.equal(CreateStaffProfileSchema.safeParse({
    userId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
    employeeCode: "ARF-EMP-001",
    divisionId: "artificial-intelligence-automation",
    jobTitle: "Platform Engineer",
    startDate: "2026-11-29",
  }).success, true);
  assert.equal(CreateStaffProfileSchema.safeParse({
    userId: "not-a-uuid", employeeCode: "bad code", divisionId: "x",
    jobTitle: "X", startDate: "not-a-date",
  }).success, false);
});

test("leave request enforces supported leave types and chronological dates", () => {
  assert.equal(CreateLeaveRequestSchema.safeParse({
    leaveType: "annual", startDate: "2026-12-01", endDate: "2026-12-05",
    reason: "Annual leave request for family time.",
  }).success, true);
  assert.equal(CreateLeaveRequestSchema.safeParse({
    leaveType: "annual", startDate: "2026-12-05", endDate: "2026-12-01",
    reason: "Annual leave request for family time.",
  }).success, false);
  assert.equal(CreateLeaveRequestSchema.safeParse({
    leaveType: "unlisted", startDate: "2026-12-01", endDate: "2026-12-02",
    reason: "This is a sufficiently long reason.",
  }).success, false);
});

test("employment status is limited to explicit HR lifecycle states", () => {
  assert.equal(EmploymentStatusSchema.safeParse("active").success, true);
  assert.equal(EmploymentStatusSchema.safeParse("terminated").success, false);
});
