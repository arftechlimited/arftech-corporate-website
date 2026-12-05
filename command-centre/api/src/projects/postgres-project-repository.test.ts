import test from "node:test";
import assert from "node:assert/strict";
import { PostgresProjectRepository } from "./postgres-project-repository.js";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";

test("project managers can list projects explicitly assigned to them", async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  const repository = new PostgresProjectRepository(db);
  await repository.list({
    organisationId: "123e4567-e89b-42d3-a456-426614174000",
    actorSubject: "project-manager-1",
    divisionIds: [],
    projectIds: ["123e4567-e89b-42d3-a456-426614174001"],
    organisationWide: false,
  });
  assert.match(calls[0]?.sql ?? "", /p\.id = ANY\(\$6::uuid\[\]\)/);
  assert.deepEqual(calls[0]?.values[5], ["123e4567-e89b-42d3-a456-426614174001"]);
});
