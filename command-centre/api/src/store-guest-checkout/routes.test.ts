import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { createGuestStoreCheckoutRouter, guestStoreRateLimitKey } from "./routes.js";

test("guest-store rate limiting tolerates Worker service bindings without a client IP", () => {
  const missingIp = { ip: undefined, get: () => undefined } as unknown as Parameters<typeof guestStoreRateLimitKey>[0];
  const forwardedIp = {
    ip: undefined,
    get: (name: string) => name.toLowerCase() === "cf-connecting-ip" ? "203.0.113.9" : undefined,
  } as unknown as Parameters<typeof guestStoreRateLimitKey>[0];
  assert.equal(guestStoreRateLimitKey(missingIp), "unknown");
  assert.equal(guestStoreRateLimitKey(forwardedIp), "203.0.113.9");
});

async function withServer(
  database: Parameters<typeof createGuestStoreCheckoutRouter>[0],
  run: (baseUrl: string) => Promise<void>,
  receiptSender?: Parameters<typeof createGuestStoreCheckoutRouter>[1],
  operationsSecret?: string,
): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.use("/api/store", createGuestStoreCheckoutRouter(database, receiptSender, operationsSecret));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
    await once(server, "close");
  }
}


const internalReceipt = {
  orderId: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
  receiptType: "customer",
  paymentMethod: "paystack",
  orderNumber: "ARF-20261211-4C0F2B6A",
  recipient: "buyer@example.com",
  customerName: "A Buyer",
  phone: "08000000000",
  deliveryAddress: "1 Example Street",
  deliveryCity: "Zuba",
  deliveryState: "FCT",
  subtotalKobo: 10000,
  deliveryKobo: 0,
  paystackFeeKobo: 153,
  chargedKobo: 10153,
  reference: "arfstore_0123456789abcdef0123456789abcdef",
  paidAt: "2026-12-11T11:44:31.000Z",
  lines: [{ productName: "4tree Efficiency Enhancer", quantity: 1, unitPriceKobo: 10000, lineTotalKobo: 10000 }],
};

test("customer-platform receipt bridge accepts Wallet receipts without Paystack fees", async () => {
  const sent: unknown[] = [];
  const walletReceipt = {
    ...internalReceipt,
    paymentMethod: "wallet" as const,
    paystackFeeKobo: 0,
    chargedKobo: 10000,
    reference: "arftech-store-wallet:order:confirmation",
  };
  const sender = { send: async (receipt: unknown) => { sent.push(receipt); return { providerMessageId: "wallet-resend-123" }; } };
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/internal/customer-platform-receipt`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-store-operations-secret": "s".repeat(40) },
      body: JSON.stringify(walletReceipt),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "sent", providerMessageId: "wallet-resend-123" });
    assert.equal(sent.length, 1);
    assert.equal((sent[0] as { paymentMethod: string }).paymentMethod, "wallet");
  }, sender as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[1], "s".repeat(40));
});

test("customer-platform receipt bridge requires the shared operations secret", async () => {
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/internal/customer-platform-receipt`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(internalReceipt),
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "invalid_internal_receipt_authorization" });
  }, { send: async () => ({ providerMessageId: "should-not-send" }) } as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[1], "s".repeat(40));
});

test("customer-platform receipt bridge sends only reconciled signed receipts", async () => {
  const sent: unknown[] = [];
  const sender = { send: async (receipt: unknown) => { sent.push(receipt); return { providerMessageId: "resend-123" }; } };
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/internal/customer-platform-receipt`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-store-operations-secret": "s".repeat(40) },
      body: JSON.stringify(internalReceipt),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "sent", providerMessageId: "resend-123" });
    assert.equal(sent.length, 1);
  }, sender as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[1], "s".repeat(40));
});

test("customer-platform receipt bridge returns a safe provider failure code for outbox retries", async () => {
  const sender = { send: async () => { throw new Error("store_receipt_provider_rejected_403"); } };
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/internal/customer-platform-receipt`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-store-operations-secret": "s".repeat(40) },
      body: JSON.stringify(internalReceipt),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "store_receipt_provider_rejected_403" });
  }, sender as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[1], "s".repeat(40));
});

test("customer-platform company receipt is restricted to the ARFTECH information address", async () => {
  const sender = { send: async () => ({ providerMessageId: "must-not-send" }) };
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/internal/customer-platform-receipt`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-store-operations-secret": "s".repeat(40) },
      body: JSON.stringify({ ...internalReceipt, receiptType: "company", recipient: "attacker@example.com" }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "internal_receipt_reconciliation_failed" });
  }, sender as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[1], "s".repeat(40));
});


const validToken = "A".repeat(43);
const validBody = {
  paymentMethod: "paystack",
  idempotencyKey: "2c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a",
  items: [{ productId: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", quantity: 1 }],
  customer: { fullName: "Test Customer", phone: "08000000000", email: "test@example.com" },
  fulfilment: { method: "delivery", address: "1 Test Street", city: "Zuba", state: "FCT", lga: "Gwagwalada" },
};

test("guest checkout cancellation releases reserved stock and closes only an unpaid order", async () => {
  const statements: string[] = [];
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("SELECT id,status,payment_status,stock_commit_status,paystack_reference")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote", payment_status: "pending", stock_commit_status: "pending", paystack_reference: null }] };
        }
        if (sql.includes("SELECT r.product_id")) return { rows: [{ product_id: "7c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a" }] };
        if (sql.includes("SELECT r.id,r.product_id,r.quantity,r.location_id,r.status")) {
          return { rows: [{ id: "8c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", product_id: "7c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", quantity: 2, location_id: "9c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "reserved" }] };
        }
        return { rows: [] };
      } }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/cancel`, {
      method: "POST", headers: { "x-guest-order-access": validToken, "content-type": "application/json" }, body: "{}",
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "cancelled" });
  });
  assert.ok(statements.some(sql => sql.includes("SET status='released'")));
  assert.ok(statements.some(sql => sql.includes("UPDATE public.catalogue_product_locations")));
  assert.ok(statements.some(sql => sql.includes("SET status='cancelled',stock_commit_status='released'")));
});

test("guest checkout cancellation rejects a missing capability token before database access", async () => {
  let touched = false;
  const database = {
    query: async () => { touched = true; return { rows: [] }; },
    transaction: async () => { touched = true; throw new Error("should_not_run"); },
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/cancel`, { method: "POST" });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "guest_order_not_found" });
  });
  assert.equal(touched, false);
});

test("guest checkout rejects a missing or malformed capability token before database access", async () => {
  let touched = false;
  const database = {
    query: async () => { touched = true; return { rows: [] }; },
    transaction: async () => { touched = true; throw new Error("should_not_run"); },
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(validBody),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_guest_checkout_request" });
  });
  assert.equal(touched, false);
});


test("guest checkout requires a selected LGA before database access", async () => {
  let touched = false;
  const database = {
    query: async () => { touched = true; return { rows: [] }; },
    transaction: async () => { touched = true; throw new Error("should_not_run"); },
  };
  const { lga: _lga, ...withoutLga } = validBody.fulfilment;
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ ...validBody, fulfilment: withoutLga }),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_guest_checkout_request" });
  });
  assert.equal(touched, false);
});


test("guest checkout rejects an LGA that does not belong to the selected state", async () => {
  let touched = false;
  const database = {
    query: async () => { touched = true; return { rows: [] }; },
    transaction: async () => { touched = true; throw new Error("should_not_run"); },
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ ...validBody, fulfilment: { ...validBody.fulfilment, state: "Lagos", lga: "Gwagwalada" } }),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_guest_checkout_request" });
  });
  assert.equal(touched, false);
});

test("guest checkout fails closed when the database is not configured", async () => {
  await withServer(undefined, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify(validBody),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "guest_checkout_database_unavailable" });
    assert.equal(response.headers.get("cache-control"), "no-store");
  });
});

test("guest delivery quote requires its capability token and configured rate", async () => {
  await withServer(undefined, async baseUrl => {
    const path = `${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`;
    const invalid = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ serviceLevel: "normal" }) });
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { error: "invalid_delivery_quote_request" });

    const unavailable = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "normal" }),
    });
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { error: "guest_checkout_database_unavailable" });

    const initialize = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/paystack/initialize`, {
      method: "POST", headers: { "x-guest-order-access": validToken },
    });
    assert.equal(initialize.status, 503);
    assert.deepEqual(await initialize.json(), { error: "guest_checkout_database_unavailable" });

    const verify = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/paystack/verify`, {
      method: "POST", headers: { "x-guest-order-access": validToken, "content-type": "application/json" }, body: "{}",
    });
    assert.equal(verify.status, 503);
    assert.deepEqual(await verify.json(), { error: "guest_checkout_database_unavailable" });
  });
});

test("fully free-shipping guest orders receive a zero quote from trusted reservation snapshots", async () => {
  const statements: string[] = [];
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            delivery_state: "FCT", delivery_city: "Zuba", delivery_quote_status: "pending",
            payment_status: "pending", subtotal_kobo: 2500 }] };
        }
        if (sql.includes("bool_and(")) {
          return { rows: [{ item_count: 1, active_reservation_count: 1, all_free_shipping: true }] };
        }
        if (sql.includes("UPDATE public.store_guest_orders")) return { rows: [] };
        throw new Error("unexpected_query");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "normal" }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { quote: { amount_kobo: number } };
    assert.equal(body.quote.amount_kobo, 0);
    assert.equal(statements.some(sql => sql.includes("store_delivery_state_rates")), false);
  });
});

test("Fast guest delivery cannot silently fall back to a Normal rate", async () => {
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string) => {
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            delivery_state: "FCT", delivery_lga: "Zuba", delivery_quote_status: "pending",
            payment_status: "pending", subtotal_kobo: 2500 }] };
        }
        if (sql.includes("bool_and(")) {
          return { rows: [{ item_count: 1, active_reservation_count: 1, all_free_shipping: false,
            delivery_offer_sets: [[]], dispatch_state_count: 1, dispatch_state: "FCT", dispatch_lga: "Zuba" }] };
        }
        if (sql.includes("UPDATE public.store_guest_orders")) return { rows: [] };
        throw new Error("unexpected_query");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "fast" }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "delivery_rates_unavailable" });
  });
});

test("Fast guest delivery uses a matching product-specific offer and exact fee", async () => {
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string, values?: readonly unknown[]) => {
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            delivery_state: "FCT", delivery_lga: "Abuja Municipal", delivery_quote_status: "pending",
            payment_status: "pending", subtotal_kobo: 2500 }] };
        }
        if (sql.includes("bool_and(")) {
          return { rows: [{ item_count: 1, active_reservation_count: 1, all_free_shipping: false,
            delivery_offer_sets: [[{ serviceLevel: "fast", country: "Nigeria", scope: "states", states: ["Federal Capital Territory"],
              lgas: {}, feeKobo: 500000, deliveryWindow: "Same day", enabled: true }]],
            dispatch_state_count: 1, dispatch_state: "FCT", dispatch_lga: "Zuba" }] };
        }
        if (sql.includes("UPDATE public.store_guest_orders")) {
          assert.equal(values?.[1], 500000);
          assert.equal(values?.[3], "fast");
          return { rows: [] };
        }
        throw new Error("unexpected_query");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "fast" }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { quote: { amount_kobo: number; service_level: string } };
    assert.equal(body.quote.amount_kobo, 500000);
    assert.equal(body.quote.service_level, "fast");
  });
});

test("guest delivery acceptance commits the quoted total only with live stock reservations", async () => {
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string) => {
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            payment_status: "pending", delivery_quote_status: "quoted", delivery_quote_amount_kobo: 500,
            delivery_quote_expires_at: new Date(Date.now() + 60_000), subtotal_kobo: 2500, stock_commit_status: "pending" }] };
        }
        if (sql.includes("JOIN public.catalogue_checkout_stock_reservations")) return { rows: [{ id: "reservation-1" }] };
        if (sql.includes("count(*)")) return { rows: [{ count: 1 }] };
        if (sql.includes("UPDATE public.store_guest_orders")) return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", grand_total_kobo: 3000 }] };
        throw new Error("unexpected_query");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ accept: true }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { order: {
      id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", grand_total_kobo: 3000, currency: "NGN",
    } });
  });
});

test("guest delivery acceptance refuses expired or missing stock reservations", async () => {
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string) => {
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            payment_status: "pending", delivery_quote_status: "quoted", delivery_quote_amount_kobo: 500,
            delivery_quote_expires_at: new Date(Date.now() + 60_000), subtotal_kobo: 2500, stock_commit_status: "pending" }] };
        }
        if (sql.includes("JOIN public.catalogue_checkout_stock_reservations")) return { rows: [] };
        if (sql.includes("count(*)")) return { rows: [{ count: 1 }] };
        throw new Error("acceptance_must_not_update_order");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ accept: true }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "guest_order_stock_reservations_expired" });
  });
});

test("zero delivery quote acceptance revalidates every reservation free-shipping entitlement", async () => {
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string) => {
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            payment_status: "pending", delivery_quote_status: "quoted", delivery_quote_amount_kobo: 0,
            delivery_quote_expires_at: new Date(Date.now() + 60_000), subtotal_kobo: 2500, stock_commit_status: "pending" }] };
        }
        if (sql.includes("JOIN public.catalogue_checkout_stock_reservations")) return { rows: [{ id: "reservation-1" }] };
        if (sql.includes("count(*)")) return { rows: [{ count: 1 }] };
        if (sql.includes("bool_and(")) {
          return { rows: [{ item_count: 1, active_reservation_count: 1, all_free_shipping: false }] };
        }
        throw new Error("zero_quote_must_not_be_accepted");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ accept: true }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "guest_order_free_shipping_entitlement_invalid" });
  });
});

test("non-free guest delivery quotes use the trusted reservation dispatch state", async () => {
  let rateValues: readonly unknown[] | undefined;
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string, values: readonly unknown[] = []) => {
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            delivery_state: "Kano", delivery_city: "Kano", delivery_lga: "Kano", delivery_quote_status: "pending",
            payment_status: "pending", subtotal_kobo: 2500 }] };
        }
        if (sql.includes("dispatch_state_count")) {
          return { rows: [{ item_count: 1, active_reservation_count: 1, all_free_shipping: false,
            dispatch_state_count: 1, dispatch_state: "Lagos", dispatch_lga: "Ikeja" }] };
        }
        if (sql.includes("FROM public.store_delivery_state_rates")) {
          rateValues = values;
          return { rows: [{ amount_kobo: 550000 }] };
        }
        if (sql.includes("UPDATE public.store_guest_orders")) return { rows: [] };
        throw new Error("unexpected_query");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "normal" }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { quote: { amount_kobo: number } };
    assert.equal(body.quote.amount_kobo, 550000);
    assert.deepEqual(rateValues, ["Lagos", "Kano", "Ikeja", "Kano"]);
  });
});

test("mixed dispatch-origin orders fail closed until multi-origin delivery pricing is configured", async () => {
  const statements: string[] = [];
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("FROM public.store_guest_orders") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: "4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a", status: "awaiting_delivery_quote",
            delivery_state: "Kano", delivery_city: "Kano", delivery_quote_status: "pending",
            payment_status: "pending", subtotal_kobo: 2500 }] };
        }
        if (sql.includes("dispatch_state_count")) {
          return { rows: [{ item_count: 2, active_reservation_count: 2, all_free_shipping: false,
            dispatch_state_count: 2, dispatch_state: "Lagos" }] };
        }
        throw new Error("unexpected_query");
      },
    }),
  };
  await withServer(database as unknown as Parameters<typeof createGuestStoreCheckoutRouter>[0], async baseUrl => {
    const response = await fetch(`${baseUrl}/api/store/guest-orders/4c0f2b6a-8d6f-4c7d-9d9a-1a1a1a1a1a1a/delivery-quote/automatic`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-guest-order-access": validToken },
      body: JSON.stringify({ serviceLevel: "normal" }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "delivery_rates_unavailable" });
    assert.equal(statements.some(sql => sql.includes("FROM public.store_delivery_state_rates")), false);
  });
});
