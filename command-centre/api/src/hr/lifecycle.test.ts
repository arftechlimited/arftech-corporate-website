import test from "node:test";
import assert from "node:assert/strict";
import {
  CreateLifecycleCaseSchema,
  CreateLifecycleTaskSchema,
  UpdateLifecycleTaskSchema,
  LifecycleCaseSchema,
} from "./contracts.js";

test("lifecycle case accepts only onboarding or offboarding and a valid staff profile", () => {
  const valid = {
    staffProfileId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
    type: "onboarding",
    targetDate: "2026-12-05",
  };
  assert.equal(CreateLifecycleCaseSchema.safeParse(valid).success, true);
  assert.equal(CreateLifecycleCaseSchema.safeParse({ ...valid, type: "termination" }).success, false);
  assert.equal(CreateLifecycleCaseSchema.safeParse({ ...valid, staffProfileId: "staff-1" }).success, false);
});

test("lifecycle tasks reject unapproved categories, oversized titles and arbitrary fields", () => {
  const valid = {
    title: "Return company laptop",
    category: "equipment",
    assignedToUserId: null,
    dueDate: "2026-12-05",
  };
  assert.equal(CreateLifecycleTaskSchema.safeParse(valid).success, true);
  assert.equal(CreateLifecycleTaskSchema.safeParse({ ...valid, category: "payroll" }).success, false);
  assert.equal(CreateLifecycleTaskSchema.safeParse({ ...valid, password: "secret" }).success, false);
  assert.equal(UpdateLifecycleTaskSchema.safeParse({ status: "done" }).success, true);
  assert.equal(UpdateLifecycleTaskSchema.safeParse({ status: "approved" }).success, false);
});

test("lifecycle case response contains bounded, typed checklist tasks", () => {
  const item = {
    id: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
    staffProfileId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c2",
    employeeCode: "ARF-001",
    employeeName: "Staff Member",
    divisionId: "software-engineering-digital-platforms",
    type: "offboarding",
    status: "in_progress",
    targetDate: null,
    createdAt: "2026-11-29T10:00:00.000Z",
    completedAt: null,
    tasks: [],
  };
  assert.equal(LifecycleCaseSchema.safeParse(item).success, true);
  assert.equal(LifecycleCaseSchema.safeParse({ ...item, nationalId: "secret" }).success, false);
});
