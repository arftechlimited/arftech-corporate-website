import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createInternalStockReservationsRouter } from "./internal-stock-reservations.js";

const secret = "a".repeat(48);
const productId = "9b9b9b9b-1111-4111-8111-111111111111";
const reservationId = "8e91f8c4-7a13-4b7f-9d45-8a72e9e57a12";
const guestTokenHash = "b".repeat(64);

async function withServer(db: unknown, run: (url: string) => Promise<void>, configuredSecret = secret) {
  const app = express();
  app.use(express.json());
  app.use("/internal", createInternalStockReservationsRouter(db as never, configuredSecret));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}

test("internal stock endpoint rejects missing and incorrect service secrets", async () => {
  await withServer(undefined, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "reserve" }),
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "internal_service_unauthorized" });
  });
  await withServer(undefined, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST", headers: { "content-type": "application/json", "x-arftech-stock-service-secret": "wrong-secret" },
      body: JSON.stringify({ action: "reserve" }),
    });
    assert.equal(response.status, 401);
  });
});

test("guest reservation requires exactly one valid owner and a valid capability hash", async () => {
  await withServer({ transaction: async () => { throw new Error("must not reach database"); } }, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({
        action: "reserve", productId, orderReference: "order-00000001",
        idempotencyKey: "checkout-idempotency-001", quantity: 1,
      }),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_reservation_request" });
  });
});

test("guest reservation stores only the hash and reserves available verified stock", async () => {
  const statements: string[] = [];
  const db = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql.includes("SELECT id FROM organisations")) return { rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
          if (sql.includes("SELECT id,name,stock_quantity,price")) return { rows: [{ id: productId, name: "4Tree Efficiency Enhancer", stock_quantity: 8, price: "12500.00" }] };
          if (sql.includes("SELECT id,status,quantity,expires_at")) return { rows: [] };
          if (sql.includes("SELECT COALESCE(SUM(quantity)")) return { rows: [{ reserved: "2" }] };
          if (sql.includes("INSERT INTO catalogue_stock_reservations")) return { rows: [{ id: reservationId, expires_at: "2026-12-06T12:15:00.000Z" }] };
          return { rows: [] };
        },
      }),
  };
  await withServer(db, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({
        action: "reserve", productId, guestTokenHash, orderReference: "order-00000001",
        idempotencyKey: "checkout-idempotency-001", quantity: 2,
      }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { reservationReference: string; status: string; productName: string; unitPrice: string };
    assert.equal(body.reservationReference, reservationId);
    assert.equal(body.status, "reserved");
    assert.equal(body.productName, "4Tree Efficiency Enhancer");
    assert.equal(body.unitPrice, "12500.00");
  });
  assert.ok(statements.some(sql => sql.includes("FOR UPDATE")));
  assert.ok(statements.some(sql => sql.includes("expires_at")));
  assert.ok(statements.some(sql => sql.includes("INSERT INTO catalogue_stock_reservations")));
});


test("commit locks the product before the reservation to keep stock lock order consistent", async () => {
  const statements: string[] = [];
  const db = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql.includes("SELECT id,product_id,organisation_id FROM catalogue_stock_reservations")) {
            return { rows: [{ id: reservationId, product_id: productId, organisation_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
          }
          if (sql.includes("SELECT id,stock_quantity FROM catalogue_products") && sql.includes("FOR UPDATE")) {
            return { rows: [{ id: productId }] };
          }
          if (sql.includes("SELECT id,product_id,organisation_id,quantity,status,expires_at")) {
            return { rows: [{
              id: reservationId, product_id: productId,
              organisation_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              quantity: 2, status: "reserved", expires_at: "2099-12-06T12:15:00.000Z",
            }] };
          }
          if (sql.includes("UPDATE catalogue_products SET stock_quantity")) return { rows: [{ id: productId }] };
          return { rows: [] };
        },
      }),
  };
  await withServer(db, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "commit", reservationReference: reservationId }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { reservationReference: reservationId, status: "committed" });
  });
  const productLock = statements.findIndex(sql => sql.includes("SELECT id,stock_quantity FROM catalogue_products") && sql.includes("FOR UPDATE"));
  const reservationLock = statements.findIndex(sql => sql.includes("SELECT id,product_id,organisation_id,quantity,status,expires_at") && sql.includes("FOR UPDATE"));
  const stockDecrement = statements.findIndex(sql => sql.includes("UPDATE catalogue_products SET stock_quantity"));
  assert.ok(productLock >= 0 && reservationLock > productLock && stockDecrement > reservationLock);
});


test("reactivates a released reservation for a safe retry with the same checkout key and quantity", async () => {
  const statements: string[] = [];
  const db = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql.includes("SELECT id FROM organisations")) return { rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
          if (sql.includes("SELECT id,name,stock_quantity,price")) return { rows: [{
            id: productId, name: "4Tree Efficiency Enhancer", stock_quantity: 8, price: "12500.00",
          }] };
          if (sql.includes("SELECT id,status,quantity,expires_at")) return { rows: [{
            id: reservationId, status: "released", quantity: 2,
            expires_at: "2026-12-06T12:00:00.000Z", unit_price: "12500.00",
          }] };
          if (sql.includes("SELECT COALESCE(SUM(quantity)")) return { rows: [{ reserved: "1" }] };
          if (sql.includes("UPDATE catalogue_stock_reservations") && sql.includes("RETURNING id,expires_at")) {
            return { rows: [{ id: reservationId, expires_at: "2026-12-06T12:15:00.000Z" }] };
          }
          return { rows: [] };
        },
      }),
  };
  await withServer(db, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({
        action: "reserve", productId, guestTokenHash, orderReference: "order-00000001",
        idempotencyKey: "checkout-idempotency-001", quantity: 2,
      }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { reservationReference: string; status: string };
    assert.equal(body.reservationReference, reservationId);
    assert.equal(body.status, "reserved");
  });
  assert.ok(statements.some(sql => sql.includes("SET status='reserved'") && sql.includes("released_at=NULL")));
});


test("extends an active stock hold for payment processing without changing stock", async () => {
  const statements: string[] = [];
  const db = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql.includes("SELECT id,product_id,organisation_id FROM catalogue_stock_reservations")) {
            return { rows: [{ id: reservationId, product_id: productId, organisation_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
          }
          if (sql.includes("SELECT id,product_id,organisation_id,quantity,status,expires_at")) {
            return { rows: [{ id: reservationId, product_id: productId,
              organisation_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", quantity: 2,
              status: "reserved", expires_at: "2099-12-06T12:15:00.000Z" }] };
          }
          if (sql.includes("GREATEST(expires_at,now()+interval '60 minutes')")) {
            return { rows: [{ expires_at: "2099-12-06T13:15:00.000Z" }] };
          }
          return { rows: [] };
        },
      }),
  };
  await withServer(db, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "extend", reservationReference: reservationId }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { status: string; expiresAt: string };
    assert.equal(body.status, "reserved");
    assert.equal(body.expiresAt, "2099-12-06T13:15:00.000Z");
  });
  assert.ok(statements.some(sql => sql.includes("interval '60 minutes'")));
  assert.equal(statements.some(sql => sql.includes("UPDATE catalogue_products SET stock_quantity")), false);
});

test("allows a late verified payment to commit an expired hold only when unreserved stock remains", async () => {
  const statements: string[] = [];
  const db = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({
        query: async (sql: string) => {
          statements.push(sql);
          if (sql.includes("SELECT id,product_id,organisation_id FROM catalogue_stock_reservations")) {
            return { rows: [{ id: reservationId, product_id: productId, organisation_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
          }
          if (sql.includes("SELECT id,stock_quantity FROM catalogue_products") && sql.includes("FOR UPDATE")) {
            return { rows: [{ id: productId, stock_quantity: 10 }] };
          }
          if (sql.includes("SELECT id,product_id,organisation_id,quantity,status,expires_at")) {
            return { rows: [{ id: reservationId, product_id: productId,
              organisation_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", quantity: 2,
              status: "expired", expires_at: "2026-12-01T12:00:00.000Z" }] };
          }
          if (sql.includes("SELECT p.stock_quantity")) return { rows: [{ stock_quantity: 10, reserved: "2" }] };
          if (sql.includes("UPDATE catalogue_products SET stock_quantity")) return { rows: [{ id: productId }] };
          return { rows: [] };
        },
      }),
  };
  await withServer(db, async url => {
    const response = await fetch(url + "/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "commit", reservationReference: reservationId }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { reservationReference: reservationId, status: "committed" });
  });
  assert.ok(statements.some(sql => sql.includes("SELECT p.stock_quantity")));
  assert.ok(statements.some(sql => sql.includes("UPDATE catalogue_products SET stock_quantity")));
});
