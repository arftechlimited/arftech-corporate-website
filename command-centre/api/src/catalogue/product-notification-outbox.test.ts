import test from "node:test";
import assert from "node:assert/strict";
import { dispatchPendingCustomerProductNotifications, enqueueCustomerProductNotification } from "./product-notification-outbox.js";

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
  const { db, updates, statements } = database();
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
  assert.ok(requestInit?.signal instanceof AbortSignal);
  assert.equal(requestInit?.signal?.aborted, false);
  assert.match(statements.find((sql) => sql.includes("WITH due AS")) ?? "", /interval '10 minutes'/);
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

test("newly published products are queued transactionally with a unique event ID", async () => {
  let sql = "";
  let values: readonly unknown[] = [];
  const queued = await enqueueCustomerProductNotification({
    query: async <Row = Record<string, unknown>>(query: string, params: readonly unknown[] = []): Promise<{ rows: Row[] }> => { if (query.includes("to_regclass")) return { rows: [{ exists: true }] as Row[] }; sql = query; values = params; return { rows: [{ event_id: String(params[0]) }] as Row[] }; },
  }, {
    productId: event.product_id, eventType: "new_product",
    title: "New product: 4Tree Booster",
    body: "A new product has just been added to ARFTECH Store. Explore it now.",
  });
  assert.equal(queued, true);
  assert.match(sql, /INSERT INTO customer_product_notification_outbox/);
  assert.match(sql, /RETURNING event_id/);
  assert.equal(values[1], event.product_id);
  assert.equal(values[2], "new_product");
  assert.equal(values[4], "A new product has just been added to ARFTECH Store. Explore it now.");
});

test("restock notices are rate-limited per product to prevent repeated inventory-change spam", async () => {
  let sql = "";
  let values: readonly unknown[] = [];
  await enqueueCustomerProductNotification({
    query: async <Row = Record<string, unknown>>(query: string, params: readonly unknown[] = []): Promise<{ rows: Row[] }> => { if (query.includes("to_regclass")) return { rows: [{ exists: true }] as Row[] }; sql = query; values = params; return { rows: [] as Row[] }; },
  }, {
    productId: event.product_id, eventType: "restock",
    title: "Back in stock: 4Tree Booster",
    body: "Additional stock is now available in ARFTECH Store.",
  });
  assert.match(sql, /created_at>now\(\)-interval '6 hours'/);
  assert.match(sql, /status IN \('pending','processing','sent'\)/);
  assert.equal(values[2], "restock");
});

test("missing production outbox table does not abort product publishing or stock updates", async () => {
  const statements: string[] = [];
  const queued = await enqueueCustomerProductNotification({
    query: async <Row = Record<string, unknown>>(sql: string): Promise<{ rows: Row[] }> => {
      statements.push(sql);
      return { rows: [{ exists: false }] as Row[] };
    },
  }, {
    productId: event.product_id, eventType: "new_product",
    title: "New product: 4Tree Booster",
    body: "A new product has just been added to ARFTECH Store. Explore it now.",
  });
  assert.equal(queued, false);
  assert.equal(statements.length, 1);
  assert.match(statements[0] || "", /to_regclass/);
});
