import assert from "node:assert/strict";
import { test } from "node:test";
import { settleVerifiedCharge } from "./paystack-routes.js";

function reconciliationDatabase(options: { quoteExpiresAt?: Date; reservationExpiresAt?: Date } = {}) {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({
        query: async (sql: string, values: readonly unknown[] = []) => {
          calls.push({ sql, values });
          if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
            return { rows: [{
              id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
              status: "awaiting_payment",
              payment_status: "processing",
              stock_commit_status: "pending",
              delivery_quote_status: "accepted",
              subtotal_kobo: 2500,
              delivery_total_kobo: 500,
              grand_total_kobo: 3000,
              delivery_quote_expires_at: options.quoteExpiresAt ?? new Date(Date.now() + 60_000),
              customer_email: "buyer@example.com",
              paystack_reference: "ARFTESTREFERENCE",
            }] };
          }
          if (sql.includes("SELECT product_id FROM public.store_guest_order_items")) {
            return { rows: [{ product_id: "5c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a" }] };
          }
          if (sql.includes("FROM public.catalogue_products")) return { rows: [{ id: "5c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a" }] };
          if (sql.includes("JOIN public.catalogue_checkout_stock_reservations")) {
            return { rows: [{
              id: "6c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
              product_id: "5c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
              status: "reserved",
              expires_at: options.reservationExpiresAt ?? new Date(Date.now() - 60_000),
              quantity: 1,
            }] };
          }
          if (sql.includes("SELECT count(*)::int AS count") && sql.includes("catalogue_checkout_stock_reservations")) {
            const expiresAt = options.reservationExpiresAt ?? new Date(Date.now() - 60_000);
            return { rows: [{ count: expiresAt.getTime() > Date.now() ? 1 : 0 }] };
          }
          if (sql.includes("UPDATE public.catalogue_checkout_stock_reservations")) {
            return { rows: [{ id: "6c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a" }] };
          }
          if (sql.includes("INSERT INTO public.store_guest_order_receipts")) return { rows: [] };
          if (sql.includes("INSERT INTO public.store_guest_order_payment_events")) {
            return { rows: [{ id: "7c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", processing_status: "received" }] };
          }
          if (sql.includes("UPDATE public.store_guest_orders")) {
            return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a" }] };
          }
          if (sql.includes("UPDATE public.store_guest_order_payment_events")) return { rows: [] };
          throw new Error("unexpected_settlement_query: " + sql);
        },
      }),
  };
  return { database: database as unknown as Parameters<typeof settleVerifiedCharge>[0], calls };
}

const successfulCharge = {
  status: "success",
  reference: "ARFTESTREFERENCE",
  amount: 3153,
  requested_amount: 3000,
  fees: 153,
  currency: "NGN",
  paid_at: "2026-12-07T10:00:00.000Z",
  customer: { email: "buyer@example.com" },
};

test("verified Paystack charge is recorded and flagged when stock reservation expired", async () => {
  const { database, calls } = reconciliationDatabase();
  const result = await settleVerifiedCharge(database, "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
    "ARFTESTREFERENCE", "charge.success", successfulCharge);
  assert.equal(result, "reconciliation_required");
  const ledger = calls.find(call => call.sql.includes("INSERT INTO public.store_guest_order_payment_events"));
  assert.ok(ledger);
  assert.equal(ledger.values[1], "paystack:ARFTESTREFERENCE");
  assert.equal(ledger.values[4], 3153);
  assert.equal(ledger.values[5], "NGN");
  const orderUpdate = calls.find(call => call.sql.includes("UPDATE public.store_guest_orders"));
  assert.ok(orderUpdate);
  assert.equal(orderUpdate.values[1], "stock_reservation_expired");
  assert.ok(calls.some(call => call.sql.includes("processing_status='reconciliation_required'")));
});

test("verified Paystack charge is flagged when delivery quote has expired", async () => {
  const { database, calls } = reconciliationDatabase({
    quoteExpiresAt: new Date(Date.now() - 60_000),
    reservationExpiresAt: new Date(Date.now() + 60_000),
  });
  const result = await settleVerifiedCharge(database, "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
    "ARFTESTREFERENCE", "server_verify", successfulCharge);
  assert.equal(result, "reconciliation_required");
  const orderUpdate = calls.find(call => call.sql.includes("UPDATE public.store_guest_orders"));
  assert.ok(orderUpdate);
  assert.equal(orderUpdate.values[1], "delivery_quote_expired");
});

test("webhook and verification settlement use the same Paystack reference ledger key", async () => {
  const webhook = reconciliationDatabase();
  const verification = reconciliationDatabase();
  await settleVerifiedCharge(webhook.database, "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
    "ARFTESTREFERENCE", "charge.success", successfulCharge);
  await settleVerifiedCharge(verification.database, "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
    "ARFTESTREFERENCE", "server_verify", successfulCharge);
  const webhookKey = webhook.calls.find(call => call.sql.includes("INSERT INTO public.store_guest_order_payment_events"))?.values[1];
  const verifyKey = verification.calls.find(call => call.sql.includes("INSERT INTO public.store_guest_order_payment_events"))?.values[1];
  assert.equal(webhookKey, "paystack:ARFTESTREFERENCE");
  assert.equal(verifyKey, webhookKey);
});

test("valid verified Paystack charge commits stock and marks the payment event processed", async () => {
  const { database, calls } = reconciliationDatabase({
    reservationExpiresAt: new Date(Date.now() + 60_000),
  });
  const result = await settleVerifiedCharge(database, "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
    "ARFTESTREFERENCE", "charge.success", successfulCharge);
  assert.equal(result, "paid");
  assert.ok(calls.some(call => call.sql.includes("UPDATE public.catalogue_checkout_stock_reservations")));
  assert.ok(calls.some(call => call.sql.includes("SET payment_status='paid',stock_commit_status='committed',status='paid'")));
  assert.ok(calls.some(call => call.sql.includes("processing_status='processed'")));
  assert.ok(calls.some(call => call.sql.includes("INSERT INTO public.store_guest_order_receipts")));
});
