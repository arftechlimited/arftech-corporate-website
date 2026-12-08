import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createCatalogueStockReservationRouter } from "./stock-reservations.js";

const secret = "stock-service-test-secret-with-at-least-32-bytes";
const productId = "11111111-1111-4111-8111-111111111111";
const orderId = "22222222-2222-4222-8222-222222222222";
const customerId = "customer-user-123";
const locationId = "33333333-3333-4333-8333-333333333333";
const idempotencyKey = "a".repeat(64);

function fakeDatabase({ productPrice = "1250.00", locationPrice = "1800.00", locationStockInitial = 6 } = {}) {
  let stock = 8;
  let locationStock = locationStockInitial;
  const reservations = new Map<string, Record<string, unknown>>();
  const db = {
    transaction: async <T>(work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: any[] }> }) => Promise<T>) =>
      work({ query: async (sql, values = []) => {
        if (sql.includes("SELECT p.id,p.name,p.price::text")) {
          return { rows: [{ id: productId, name: "Test product", price: productPrice, stock_quantity: stock }] };
        }
        if (sql.includes("FROM public.catalogue_product_locations") && sql.includes("lower(state) IN")) return { rows: [{ id: locationId, unit_price: locationPrice, stock_quantity: locationStock, state: "FCT", city: "Zuba", stock_location: "Zuba Warehouse", dispatch_point: "Zuba depot" }] };
        if (sql.includes("FROM public.catalogue_product_locations") && sql.includes("WHERE id=$1::uuid AND product_id=$2::uuid AND is_active=true")) return { rows: [{ id: locationId, unit_price: "1800.00", stock_quantity: locationStock, state: "Katsina", city: "Katsina", stock_location: "Warehouse A", dispatch_point: "Katsina depot" }] };
        if (sql.includes("UPDATE public.catalogue_product_locations SET stock_quantity=stock_quantity-$2")) { locationStock -= Number(values[1]); return { rows: [] }; }
        if (sql.includes("UPDATE public.catalogue_product_locations") && sql.includes("SET stock_quantity=stock_quantity+$2")) { locationStock += Number(values[1]); return { rows: [] }; }
        if (sql.includes("UPDATE public.catalogue_checkout_stock_reservations") && sql.includes("RETURNING quantity")) {
          return { rows: [] };
        }
        if (sql.includes("SELECT id,order_reference,quantity,customer_id")) {
          const row = [...reservations.values()].find(item => item.product_id === values[0] && item.idempotency_key === values[1]);
          return { rows: row ? [row] : [] };
        }
        if (sql.includes("UPDATE public.catalogue_products SET stock_quantity=stock_quantity-$2")) {
          stock -= Number(values[1]); return { rows: [] };
        }
        if (sql.includes("INSERT INTO public.catalogue_checkout_stock_reservations")) {
          reservations.set(String(values[0]), {
            id: values[0], product_id: values[1], order_reference: values[2],
            idempotency_key: values[3], customer_id: values[4], guest_token_hash: values[5],
            quantity: values[6], unit_price: values[7], product_name: values[8],
            status: "reserved", expires_at: values[9], location_id: values[10] ?? null, location_snapshot: values[11] ? JSON.parse(String(values[11])) : {},
          });
          return { rows: [] };
        }
        if (sql.includes("SELECT product_id FROM public.catalogue_checkout_stock_reservations")) {
          const row = reservations.get(String(values[0]));
          return { rows: row ? [{ product_id: row.product_id }] : [] };
        }
        if (sql.includes("SELECT id,product_id,quantity,status,expires_at")) {
          const row = reservations.get(String(values[0]));
          return { rows: row ? [row] : [] };
        }
        if (sql.includes("UPDATE public.catalogue_checkout_stock_reservations SET status='released'")) {
          const row = reservations.get(String(values[0]));
          if (row) row.status = "released";
          return { rows: [] };
        }
        if (sql.includes("UPDATE public.catalogue_checkout_stock_reservations") && sql.includes("SET status='reserved'")) {
          const row = reservations.get(String(values[0]));
          if (row) { row.status = "reserved"; row.expires_at = values[1]; }
          return { rows: [] };
        }
        if (sql.includes("UPDATE public.catalogue_products SET stock_quantity=stock_quantity+$2")) {
          stock += Number(values[1]); return { rows: [] };
        }
        if (sql.includes("SELECT id FROM public.catalogue_products")) return { rows: [{ id: productId }] };
        throw new Error("unexpected query: " + sql);
      } }),
  };
  return { db, reservations, getStock: () => stock, getLocationStock: () => locationStock };
}

async function start(database: unknown) {
  const app = express();
  app.use(express.json());
  app.use("/api/internal/stock", createCatalogueStockReservationRouter(database as never, secret));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}` };
}

test("stock reservation endpoint rejects missing internal credentials", async () => {
  const { server, url } = await start(fakeDatabase().db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "reserve" }),
    });
    assert.equal(response.status, 401);
  } finally { server.close(); await once(server, "close"); }
});

test("authenticated Wallet reservation automatically selects Zuba and replays idempotently", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  const payload = { action: "reserve", productId, orderReference: orderId, idempotencyKey, customerId, quantity: 2 };
  try {
    const send = () => fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify(payload),
    });
    const first = await send();
    assert.equal(first.status, 200);
    const firstBody = await first.json() as Record<string, unknown>;
    assert.equal(firstBody.status, "reserved");
    assert.equal(firstBody.productName, "Test product");
    assert.equal(firstBody.unitPrice, "1800.00");
    assert.equal(firstBody.locationId, locationId);
    assert.equal((firstBody.locationSnapshot as { city: string }).city, "Zuba");
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 4);
    const second = await send();
    assert.equal(second.status, 200);
    const secondBody = await second.json() as Record<string, unknown>;
    assert.equal(secondBody.reservationReference, firstBody.reservationReference);
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 4);
  } finally { server.close(); await once(server, "close"); }
});

test("release restores stock once and is idempotent", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  const headers = { "content-type": "application/json", "x-arftech-stock-service-secret": secret };
  try {
    const reserved = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "reserve", productId, orderReference: orderId, idempotencyKey, customerId, quantity: 3 }),
    });
    const body = await reserved.json() as { reservationReference: string };
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 3);
    const release = () => fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "release", reservationReference: body.reservationReference }),
    });
    assert.equal((await release()).status, 200);
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 6);
    assert.equal((await release()).status, 200);
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 6);
  } finally { server.close(); await once(server, "close"); }
});


test("location reservation uses location price and release restores only that location", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  const headers = { "content-type": "application/json", "x-arftech-stock-service-secret": secret };
  try {
    const reserved = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId, idempotencyKey: "b".repeat(64), customerId, quantity: 2 }),
    });
    assert.equal(reserved.status, 200);
    const body = await reserved.json() as { reservationReference: string; unitPrice: string; locationId: string; locationSnapshot: { state: string; city: string; stockLocation: string; dispatchPoint: string } };
    assert.equal(body.unitPrice, "1800.00");
    assert.equal(body.locationId, locationId);
    assert.equal(body.locationSnapshot.state, "Katsina");
    assert.equal(body.locationSnapshot.city, "Katsina");
    assert.equal(body.locationSnapshot.dispatchPoint, "Katsina depot");
    assert.equal(state.getLocationStock(), 4);
    assert.equal(state.getStock(), 8);
    const released = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "release", reservationReference: body.reservationReference }),
    });
    assert.equal(released.status, 200);
    assert.equal(state.getLocationStock(), 6);
    assert.equal(state.getStock(), 8);
  } finally { server.close(); await once(server, "close"); }
});


test("public Store location feed requires the private stock-service secret and returns active stocked locations", async () => {
  const database = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      assert.match(sql, /l\.is_active=true AND l\.stock_quantity>0/);
      assert.match(sql, /p\.workflow_status='approved'/);
      assert.equal(values[0], productId);
      return { rows: [{
        id: locationId, state: "Katsina", city: "Katsina",
        stock_location: "Warehouse A", dispatch_point: "Katsina depot",
        unit_price: "1800.00", stock_quantity: 4,
      }] };
    },
    transaction: async () => { throw new Error("not_used"); },
  };
  const { server, url } = await start(database);
  try {
    const denied = await fetch(url + "/api/internal/stock/products/" + productId + "/locations");
    assert.equal(denied.status, 401);
    const response = await fetch(url + "/api/internal/stock/products/" + productId + "/locations", {
      headers: { "x-arftech-stock-service-secret": secret },
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { locations: Array<{id:string;state:string;stockQuantity:number}> };
    assert.equal(body.locations.length, 1);
    const firstLocation = body.locations[0];
    assert.ok(firstLocation);
    assert.equal(firstLocation.id, locationId);
    assert.equal(firstLocation.state, "Katsina");
    assert.equal(firstLocation.stockQuantity, 4);
  } finally { server.close(); await once(server, "close"); }
});


test("guest reservation automatically selects the Zuba FCT dispatch location", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, orderReference: orderId,
        idempotencyKey: "c".repeat(64), guestTokenHash: "d".repeat(64), quantity: 2 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { locationId: string; locationSnapshot: { state: string; city: string; dispatchPoint: string } };
    assert.equal(body.locationId, locationId);
    assert.equal(body.locationSnapshot.state, "FCT");
    assert.equal(body.locationSnapshot.city, "Zuba");
    assert.equal(body.locationSnapshot.dispatchPoint, "Zuba depot");
    assert.equal(state.getLocationStock(), 4);
    assert.equal(state.getStock(), 8);
  } finally { server.close(); await once(server, "close"); }
});

test("guest reservation rejects a customer-supplied dispatch location", async () => {
  const { server, url } = await start(fakeDatabase().db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId,
        idempotencyKey: "e".repeat(64), guestTokenHash: "f".repeat(64), quantity: 1 }),
    });
    assert.equal(response.status, 400);
  } finally { server.close(); await once(server, "close"); }
});

test("reservation rejects a location with no valid selling price", async () => {
  const state = fakeDatabase({ locationPrice: "0.00" });
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, orderReference: orderId,
        idempotencyKey: "9".repeat(64), guestTokenHash: "8".repeat(64), quantity: 1 }),
    });
    assert.equal(response.status, 409);
    assert.equal(state.getLocationStock(), 6);
    assert.equal(state.reservations.size, 0);
  } finally { server.close(); await once(server, "close"); }
});

test("reservation rejects a product without a valid catalogue price", async () => {
  const state = fakeDatabase({ productPrice: "0.00" });
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, orderReference: orderId,
        idempotencyKey: "7".repeat(64), customerId, quantity: 1 }),
    });
    assert.equal(response.status, 404);
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 6);
    assert.equal(state.reservations.size, 0);
  } finally { server.close(); await once(server, "close"); }
});


test("reservation retry returns the original reservation after it consumed the final unit", async () => {
  const state = fakeDatabase({ locationStockInitial: 2 });
  const { server, url } = await start(state.db);
  const payload = { action: "reserve", productId, orderReference: orderId,
    idempotencyKey: "f".repeat(64), customerId, quantity: 2 };
  try {
    const send = () => fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify(payload),
    });
    const first = await send();
    assert.equal(first.status, 200);
    const firstBody = await first.json() as { reservationReference: string };
    assert.equal(state.getLocationStock(), 0);

    // Simulate a lost first response: the retry must replay the same reservation.
    const retry = await send();
    assert.equal(retry.status, 200);
    const retryBody = await retry.json() as { reservationReference: string };
    assert.equal(retryBody.reservationReference, firstBody.reservationReference);
    assert.equal(state.getLocationStock(), 0);
    assert.equal(state.reservations.size, 1);
  } finally { server.close(); await once(server, "close"); }
});


test("released reservation can be safely reacquired with the same checkout idempotency key", async () => {
  const state = fakeDatabase({ locationStockInitial: 3 });
  const { server, url } = await start(state.db);
  const headers = { "content-type": "application/json", "x-arftech-stock-service-secret": secret };
  const payload = { action: "reserve", productId, orderReference: orderId,
    idempotencyKey: "9".repeat(64), customerId, quantity: 2 };
  try {
    const reserve = () => fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers, body: JSON.stringify(payload),
    });
    const first = await reserve();
    assert.equal(first.status, 200);
    const firstBody = await first.json() as { reservationReference: string };
    assert.equal(state.getLocationStock(), 1);

    const released = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "release", reservationReference: firstBody.reservationReference }),
    });
    assert.equal(released.status, 200);
    assert.equal(state.getLocationStock(), 3);

    const retry = await reserve();
    assert.equal(retry.status, 200);
    const retryBody = await retry.json() as { reservationReference: string };
    assert.equal(retryBody.reservationReference, firstBody.reservationReference);
    assert.equal(state.getLocationStock(), 1);
    assert.equal(state.reservations.size, 1);
  } finally { server.close(); await once(server, "close"); }
});
