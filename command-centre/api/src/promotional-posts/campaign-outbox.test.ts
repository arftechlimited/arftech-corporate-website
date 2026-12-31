import test from "node:test";
import assert from "node:assert/strict";
import { dispatchPendingPromotionalCampaigns, enqueueActivePromotionalCampaigns } from "./campaign-outbox.js";
import type { PromotionalDatabase } from "./contracts.js";

const campaign = {
  id: "outbox-row",
  post_id: "11111111-1111-4111-8111-111111111111",
  campaign_id: "22222222-2222-4222-8222-222222222222",
  title: "New product",
  body: "Now available",
  destination_url: "https://arftech.com.ng/store",
  attempts: 1,
};

function database(inserted = true): { db: PromotionalDatabase; statements: string[]; updates: unknown[][] } {
  const statements: string[] = [];
  const updates: unknown[][] = [];
  const db: PromotionalDatabase = {
    async query<Row>(sql: string, values: readonly unknown[] = []) {
      statements.push(sql);
      if (sql.includes("INSERT INTO promotional_campaign_outbox")) {
        return { rows: (inserted ? [{ post_id: campaign.post_id }] : []) as Row[] };
      }
      if (sql.includes("WITH due AS")) return { rows: [campaign] as Row[] };
      if (sql.includes("UPDATE promotional_campaign_outbox")) updates.push([...values]);
      return { rows: [] as Row[] };
    },
  };
  return { db, statements, updates };
}

test("outbox discovers only active published promotions and inserts idempotently", async () => {
  const { db, statements } = database(false);
  assert.equal(await enqueueActivePromotionalCampaigns(db), 0);
  const sql = statements[0] ?? "";
  assert.match(sql, /status='published'/);
  assert.match(sql, /starts_at<=now\(\)/);
  assert.match(sql, /ends_at>now\(\)/);
  assert.match(sql, /ON CONFLICT \(post_id\) DO NOTHING/);
});

test("missing campaign secret leaves the outbox queued without contacting the API", async () => {
  const { db } = database();
  let calls = 0;
  const result = await dispatchPendingPromotionalCampaigns(db, async () => {
    calls++;
    return { ok: true, status: 200, json: async () => ({ accepted: true }) };
  }, undefined);
  assert.deepEqual(result, { enqueued: 1, sent: 0, deferred: 0 });
  assert.equal(calls, 0);
});

test("successful delivery records sent state and uses only a safe internal action URL", async () => {
  const { db, updates, statements } = database();
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const result = await dispatchPendingPromotionalCampaigns(db, async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return { ok: true, status: 200, json: async () => ({ accepted: true, recipient_count: 7 }) };
  }, "a".repeat(48));
  assert.deepEqual(result, { enqueued: 1, sent: 1, deferred: 0 });
  assert.equal(requestUrl, "https://api.arftech.com.ng/api/internal/admin/customer-promotion-campaigns");
  assert.equal(new Headers(requestInit?.headers).get("x-arftech-promotion-campaign-secret"), "a".repeat(48));
  assert.ok(requestInit?.signal instanceof AbortSignal);
  assert.equal(requestInit?.signal?.aborted, false);
  assert.match(statements.find((sql) => sql.includes("WITH due AS")) ?? "", /interval '10 minutes'/);
  const payload = JSON.parse(String(requestInit?.body));
  assert.equal(payload.action_url, "/");
  assert.equal(payload.post_id, campaign.post_id);
  assert.ok(updates.length >= 1);
});

test("temporary API failures are returned to pending state for retry", async () => {
  const { db, updates } = database();
  const result = await dispatchPendingPromotionalCampaigns(db, async () => ({
    ok: false, status: 503, json: async () => ({}),
  }), "b".repeat(48));
  assert.deepEqual(result, { enqueued: 1, sent: 0, deferred: 1 });
  assert.equal(updates.length, 1);
  assert.equal(updates[0]?.[2], "platform_api_http_503");
});
