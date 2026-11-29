import test from "node:test";
import assert from "node:assert/strict";
import { ExecutiveOverviewSchema } from "./overview.js";

const valid = {
  generatedAt: "2026-11-29T12:00:00.000Z",
  organisation: {
    activeProjects: 12,
    projectsAtRisk: 2,
    openTasks: 38,
    overdueTasks: 4,
    openEnquiries: 7,
    pendingApprovals: 3,
  },
  divisions: [{
    divisionId: "software-engineering-digital-platforms",
    activeProjects: 4,
    openTasks: 10,
    overdueTasks: 1,
  }],
};

test("accepts a complete executive overview payload", () => {
  assert.deepEqual(ExecutiveOverviewSchema.parse(valid), valid);
});

test("rejects negative counts and malformed timestamps", () => {
  assert.equal(ExecutiveOverviewSchema.safeParse({
    ...valid,
    organisation: { ...valid.organisation, activeProjects: -1 },
  }).success, false);
  assert.equal(ExecutiveOverviewSchema.safeParse({
    ...valid,
    generatedAt: "not-a-date",
  }).success, false);
});

test("rejects more division rows than the approved eight", () => {
  const divisions = Array.from({ length: 9 }, (_, index) => ({
    divisionId: `division-${index}`,
    activeProjects: 0,
    openTasks: 0,
    overdueTasks: 0,
  }));
  assert.equal(ExecutiveOverviewSchema.safeParse({ ...valid, divisions }).success, false);
});
