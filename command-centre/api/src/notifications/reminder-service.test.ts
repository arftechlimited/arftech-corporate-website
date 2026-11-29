import test from "node:test";
import assert from "node:assert/strict";
import { generateCrmFollowUpReminders } from "./reminder-service.js";

test("CRM reminder job inserts due work using an idempotent database query", async () => {
  let sql = "";
  const db = {
    transaction: async (
      work: (tx: { query: (query: string) => Promise<{ rows: { id: string }[] }> }) => Promise<unknown>,
    ) => {
      return work({
        query: async (query: string) => {
          sql = query;
          return { rows: [{ id: "one" }, { id: "two" }] };
        },
      });
    },
  };
  const result = await generateCrmFollowUpReminders(db as never);
  assert.deepEqual(result, { created: 2 });
  assert.match(sql, /ON CONFLICT \(organisation_id,recipient_user_id,dedupe_key\) DO NOTHING/);
  assert.match(sql, /a\.completed_at IS NULL/);
  assert.match(sql, /interval '24 hours'/);
  assert.match(sql, /notification_delivery_attempts/);
});
