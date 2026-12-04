import assert from "node:assert/strict";
import test from "node:test";
import { expireStockReservations } from "./stock-reservation-expiry.js";

test("expiry restores stock only after a guarded reserved-to-expired transition", async () => {
  const statements: string[] = [];
  const db = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("SELECT id,product_id,organisation_id,quantity")) {
          return { rows: [{ id: "11111111-1111-4111-8111-111111111111", product_id: "22222222-2222-4222-8222-222222222222", organisation_id: "33333333-3333-4333-8333-333333333333", quantity: 3 }] };
        }
        if (sql.includes("UPDATE catalogue_stock_reservations")) return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
        if (sql.includes("UPDATE catalogue_products")) return { rows: [{ stock_quantity: 13 }] };
        throw new Error("unexpected query");
      } }),
  };
  const result = await expireStockReservations(db as never);
  assert.deepEqual(result, { expired: 1, restoredUnits: 3 });
  assert.match(statements[0]!, /status='reserved' AND expires_at <= now\(\)/);
  assert.match(statements[0]!, /ORDER BY expires_at,id\\s+LIMIT \\$1::integer\\s+FOR UPDATE SKIP LOCKED/);
  assert.match(statements[1]!, /status='reserved' AND expires_at <= now\(\)/);
  assert.match(statements[1]!, /RETURNING id/);
  assert.match(statements[2]!, /stock_quantity=stock_quantity\+\$2::integer/);
});

test("expiry does not restore stock when another worker already transitioned the hold", async () => {
  let productUpdated = false;
  const db = {
    transaction: async (work: (tx: { query: (sql: string) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        if (sql.includes("SELECT id,product_id,organisation_id,quantity")) {
          return { rows: [{ id: "11111111-1111-4111-8111-111111111111", product_id: "22222222-2222-4222-8222-222222222222", organisation_id: "33333333-3333-4333-8333-333333333333", quantity: 3 }] };
        }
        if (sql.includes("UPDATE catalogue_stock_reservations")) return { rows: [] };
        if (sql.includes("UPDATE catalogue_products")) productUpdated = true;
        return { rows: [] };
      } }),
  };
  const result = await expireStockReservations(db as never);
  assert.deepEqual(result, { expired: 0, restoredUnits: 0 });
  assert.equal(productUpdated, false);
});

test("expiry rejects unsafe batch sizes", async () => {
  await assert.rejects(() => expireStockReservations({} as never, 0), /invalid_expiry_batch_size/);
  await assert.rejects(() => expireStockReservations({} as never, 5001), /invalid_expiry_batch_size/);
});

test("missing product aborts the transaction rather than committing a stockless expiry", async () => {
  const db = {
    transaction: async (work: (tx: { query: (sql: string) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        if (sql.includes("SELECT id,product_id,organisation_id,quantity")) {
          return { rows: [{ id: "11111111-1111-4111-8111-111111111111", product_id: "22222222-2222-4222-8222-222222222222", organisation_id: "33333333-3333-4333-8333-333333333333", quantity: 3 }] };
        }
        if (sql.includes("UPDATE catalogue_stock_reservations")) return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
        if (sql.includes("UPDATE catalogue_products")) return { rows: [] };
        return { rows: [] };
      } }),
  };
  await assert.rejects(() => expireStockReservations(db as never), /reservation_product_missing/);
});
