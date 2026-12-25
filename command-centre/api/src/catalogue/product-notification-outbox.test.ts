import test from "node:test";
import assert from "node:assert/strict";
import { dispatchPendingCustomerProductNotifications } from "./product-notification-outbox.js";

const event = {
  id: "outbox-row",
  event_id: "11111111-1111-4111-8111-111111111111",
  product_id: "22222222-2222-4222-8222-222222222222",
  event_type: "restock",
  title: "Back in stock: 4Tree Booster",
  body: "Additional stock is now available in ARFTECH Store.",
  action_url: "/store.html",
  attempts: 1,
};
function database() {
  const statements: string[] = [];
  const updates: unknown[][] = [];
  const db = {
    async query<Row>(sql: string, values: readonly unknown[] = []) {
      statements.push(sql);
      if (sql.includes("WITH due AS")) return { rows: [event] as Row[] };
      if (sql.includes("UPDATE customer_product_notification_outbox")) updates.push([...values]);
      return { rows: [] as Row[] };
    },
  };
  return { db, statements, updates };
}

test("missing secret leaves product notifications queued without API calls", async () => {
  const { db } = database();
  let calls = 0;
  const result = await dispatchPendingCustomerProductNotifications(db, async () => {
    calls++;
    return { ok: true, status: 200, json: async () => ({ accepted: true }) };
  }, undefined);
  assert.deepEqual(result, { sent: 0, deferred: 0 });
  assert.equal(calls, 0);
});

test("product notification dispatch uses idempotent event IDs and product inbox category", async () => {
  const { db, updates } = database();
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const result = await dispatchPendingCustomerProductNotifications(db, async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return { ok: true, status: 200, json: async () => ({ accepted: true, recipient_count: 5 }) };
  }, "c".repeat(48));
  assert.deepEqual(result, { sent: 1, deferred: 0 });
  assert.equal(requestUrl, "https://api.arftech.com.ng/api/internal/admin/customer-promotion-campaigns");
  assert.equal(new Headers(requestInit?.headers).get("x-arftech-promotion-campaign-secret"), "c".repeat(48));
  const payload = JSON.parse(String(requestInit?.body));
  assert.equal(payload.post_id, event.event_id);
  assert.equal(payload.campaign_id, event.event_id);
  assert.equal(payload.category, "product");
  assert.equal(payload.action_url, "/store.html");
  assert.equal(updates.length, 1);
});

test("temporary product notification API failures remain retryable", async () => {
  const { db, updates } = database();
  const result = await dispatchPendingCustomerProductNotifications(db, async () => ({
    ok: false, status: 503, json: async () => ({}),
  }), "d".repeat(48));
  assert.deepEqual(result, { sent: 0, deferred: 1 });
  assert.equal(updates.length, 1);
  assert.equal(updates[0]?.[2], "platform_api_http_503");
});
