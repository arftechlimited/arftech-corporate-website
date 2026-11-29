import test from "node:test";
import assert from "node:assert/strict";
import { CreateTaskSchema, UpdateTaskSchema, TaskListSchema } from "./contracts.js";

test("task creation validates priority, dates and bounded content", () => {
  assert.equal(CreateTaskSchema.safeParse({
    divisionId: "artificial-intelligence-automation",
    title: "Review automation workflow",
    priority: "high",
    dueAt: "2026-12-05T12:00:00.000Z",
  }).success, true);
  assert.equal(CreateTaskSchema.safeParse({
    divisionId: "ai",
    title: "x",
    priority: "critical",
  }).success, false);
});

test("task updates require at least one supported field", () => {
  assert.equal(UpdateTaskSchema.safeParse({}).success, false);
  assert.equal(UpdateTaskSchema.safeParse({ status: "done" }).success, true);
});

test("task list rejects malformed provider output", () => {
  assert.equal(TaskListSchema.safeParse([]).success, true);
  assert.equal(TaskListSchema.safeParse([{ id: "invalid" }]).success, false);
});
