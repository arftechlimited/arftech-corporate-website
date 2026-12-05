import test from "node:test";
import assert from "node:assert/strict";
import { PostgresCrmRepository } from "./postgres-crm-repository.js";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";

function fakeDatabase() {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    return { rows: [] as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = { query, transaction: async (work) => work(tx) };
  return { db, calls };
}

test("website catalogue enquiries obey the same division and owner scope as other enquiries", async () => {
  const { db, calls } = fakeDatabase();
  const repository = new PostgresCrmRepository(db);
  await repository.list({
    organisationId: "123e4567-e89b-42d3-a456-426614174000",
    actorSubject: "staff-1",
    divisionIds: ["division-a"],
    organisationWide: false,
  }, {});
  const query = calls[0]?.sql ?? "";
  assert.match(query, /e\.division_id = ANY\(\$6::text\[\]\)/);
  assert.match(query, /e\.owner_user_id = u\.id/);
  assert.doesNotMatch(query, /e\.source\s*=\s*'website_product_catalogue'/);
  assert.equal(calls[0]?.values[4], false);
  assert.deepEqual(calls[0]?.values[5], ["division-a"]);
});
