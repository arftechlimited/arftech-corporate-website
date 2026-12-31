import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createCatalogueStockReservationRouter } from "./stock-reservations.js";

const secret = "stock-service-test-secret-with-at-least-32-bytes";
const productId = "fe243086-6608-4e72-8be0-0b8d09e9af28";
const orderId = "22222222-2222-4222-8222-222222222222";
const customerId = "customer-user-123";
const locationId = "46cef4ea-20ba-4dfd-9f22-d3b0e03fc554";
const idempotencyKey = "a".repeat(64);

function fakeDatabase({ productPrice = "1250.00", locationPrice = "1250.00", locationStockInitial = 6, explicitLocationState = "FCT", explicitLocationCity = "Zuba", explicitDispatchPoint = "Zuba depot", explicitFreeShipping = true, dispatchState = "FCT", dispatchCity = "Zuba", dispatchPoint = "Zuba depot", dispatchFreeShipping = true, customerMinimumOrder = 1, customerMaximumOrder = null as number | null, minimumSellingPrice = "1250.00", quantityPricingEnabled = false, priceTiers = [] as Array<{minimum_quantity:number;maximum_quantity:number|null;unit_price:string}> } = {}) {
  let stock = 8;
  let locationStock = locationStockInitial;
  let automaticLocationSelections = 0;
  const reservations = new Map<string, Record<string, unknown>>();
  const db = {
    transaction: async <T>(work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: any[] }> }) => Promise<T>) =>
      work({ query: async (sql, values = []) => {
        if (sql.includes("SELECT p.id,p.name,p.price::text")) {
          return { rows: [{ id: productId, name: "Test product", price: productPrice, stock_quantity: stock,
            customer_minimum_order: customerMinimumOrder, customer_maximum_order: customerMaximumOrder,
            minimum_selling_price: minimumSellingPrice, quantity_pricing_enabled: quantityPricingEnabled }] };
        }
        if (sql.includes("FROM public.catalogue_product_price_tiers")) {
          const quantity=Number(values[1]);
          const match=priceTiers.filter((tier:any)=>tier.minimum_quantity<=quantity&&(tier.maximum_quantity==null||tier.maximum_quantity>=quantity)).sort((a:any,b:any)=>b.minimum_quantity-a.minimum_quantity)[0];
          return { rows: match ? [{ unit_price: match.unit_price }] : [] };
        }
        if (sql.includes("FROM public.catalogue_product_locations") && sql.includes("WHERE product_id=$1::uuid AND is_active=true")) { automaticLocationSelections++; return { rows: [{ id: locationId, unit_price: locationPrice, stock_quantity: locationStock, state: dispatchState, city: dispatchCity, stock_location: dispatchCity + " Warehouse", dispatch_point: dispatchPoint, free_shipping: dispatchFreeShipping, free_shipping_country: "Nigeria", free_shipping_scope: dispatchFreeShipping ? "country" : "none", free_shipping_states: [], free_shipping_lgas: {} }] }; }
        if (sql.includes("FROM public.catalogue_product_locations") && sql.includes("WHERE id=$1::uuid AND product_id=$2::uuid AND is_active=true")) return { rows: [{ id: locationId, unit_price: locationPrice, stock_quantity: locationStock, state: explicitLocationState, city: explicitLocationCity, stock_location: explicitLocationCity === "Zuba" ? "Zuba Warehouse" : "Warehouse A", dispatch_point: explicitDispatchPoint, free_shipping: explicitFreeShipping, free_shipping_country: "Nigeria", free_shipping_scope: explicitFreeShipping ? "country" : "none", free_shipping_states: [], free_shipping_lgas: {} }] };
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
        if (sql.includes("UPDATE public.catalogue_products SET stock_quantity=stock_quantity+$2")) {
          stock += Number(values[1]); return { rows: [] };
        }
        if (sql.includes("SELECT id FROM public.catalogue_products")) return { rows: [{ id: productId }] };
        throw new Error("unexpected query: " + sql);
      } }),
  };
  return { db, reservations, getStock: () => stock, getLocationStock: () => locationStock, getAutomaticLocationSelections: () => automaticLocationSelections };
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

test("stock reservation enforces product minimum and maximum quantities", async () => {
  const state=fakeDatabase({customerMinimumOrder:5,customerMaximumOrder:8,locationStockInitial:20});
  const {server,url}=await start(state.db);
  const headers={"content-type":"application/json","x-arftech-stock-service-secret":secret};
  try{
    const send=(quantity:number)=>fetch(url+"/api/internal/stock/reservations",{method:"POST",headers,
      body:JSON.stringify({action:"reserve",productId,locationId,orderReference:orderId,idempotencyKey:"c".repeat(64),customerId,quantity})});
    const below=await send(4);assert.equal(below.status,409);assert.equal((await below.json() as any).error,"product_minimum_order_not_met");
    const above=await send(9);assert.equal(above.status,409);assert.equal((await above.json() as any).error,"product_maximum_order_exceeded");
    assert.equal(state.getLocationStock(),20);
  }finally{server.close();await once(server,"close");}
});

test("stock reservation applies the qualifying bulk tier and never crosses the selling price floor", async () => {
  const state=fakeDatabase({productPrice:"1000.00",minimumSellingPrice:"900.00",quantityPricingEnabled:true,
    customerMinimumOrder:1,customerMaximumOrder:20,locationStockInitial:20,
    priceTiers:[{minimum_quantity:10,maximum_quantity:20,unit_price:"900.00"}]});
  const {server,url}=await start(state.db);
  try{
    const response=await fetch(url+"/api/internal/stock/reservations",{method:"POST",
      headers:{"content-type":"application/json","x-arftech-stock-service-secret":secret},
      body:JSON.stringify({action:"reserve",productId,locationId,orderReference:orderId,idempotencyKey:"d".repeat(64),customerId,quantity:10})});
    assert.equal(response.status,200);
    const body=await response.json() as {unitPrice:string};
    assert.equal(body.unitPrice,"900.00");
  }finally{server.close();await once(server,"close");}
});

test("stock reservation rejects a tier price below the configured minimum selling price", async () => {
  const state=fakeDatabase({productPrice:"1000.00",minimumSellingPrice:"900.00",quantityPricingEnabled:true,
    locationStockInitial:20,priceTiers:[{minimum_quantity:5,maximum_quantity:10,unit_price:"850.00"}]});
  const {server,url}=await start(state.db);
  try{
    const response=await fetch(url+"/api/internal/stock/reservations",{method:"POST",
      headers:{"content-type":"application/json","x-arftech-stock-service-secret":secret},
      body:JSON.stringify({action:"reserve",productId,locationId,orderReference:orderId,idempotencyKey:"e".repeat(64),customerId,quantity:5})});
    assert.equal(response.status,409);
    assert.equal((await response.json() as any).error,"product_pricing_policy_invalid");
    assert.equal(state.getLocationStock(),20);
  }finally{server.close();await once(server,"close");}
});

test("stock reservation accepts the shared upper request bound and then enforces actual stock", async () => {
  const state=fakeDatabase();
  const {server,url}=await start(state.db);
  try{
    const response=await fetch(url+"/api/internal/stock/reservations",{method:"POST",
      headers:{"content-type":"application/json","x-arftech-stock-service-secret":secret},
      body:JSON.stringify({action:"reserve",productId,locationId,orderReference:orderId,idempotencyKey:"f".repeat(64),customerId,quantity:100001})});
    assert.equal(response.status,409);
    assert.equal((await response.json() as any).error,"insufficient_stock");
  }finally{server.close();await once(server,"close");}
});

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

test("authenticated Wallet reservation uses the explicit Zuba location and replays idempotently", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  const payload = { action: "reserve", productId, locationId, orderReference: orderId, idempotencyKey, customerId, quantity: 2 };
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
    assert.equal(firstBody.unitPrice, "1250.00");
    assert.equal(firstBody.locationId, locationId);
    assert.equal((firstBody.locationSnapshot as { city: string }).city, "Zuba");
    assert.equal((firstBody.locationSnapshot as { freeShipping: boolean }).freeShipping, true);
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

test("automatic-location reservation replay returns the original location without selecting a new one", async () => {
  const state = fakeDatabase({ dispatchState: "FCT", dispatchCity: "Zuba", dispatchPoint: "Zuba depot" });
  const { server, url } = await start(state.db);
  const headers = { "content-type": "application/json", "x-arftech-stock-service-secret": secret };
  const payload = { action: "reserve", productId, orderReference: orderId, idempotencyKey: "9".repeat(64), customerId, quantity: 2 };
  try {
    const first = await fetch(url + "/api/internal/stock/reservations", { method: "POST", headers, body: JSON.stringify(payload) });
    assert.equal(first.status, 200);
    const firstBody = await first.json() as { reservationReference: string; locationId: string; locationSnapshot: { city: string } };
    assert.equal(firstBody.locationSnapshot.city, "Zuba");
    assert.equal(state.getAutomaticLocationSelections(), 1);
    const replay = await fetch(url + "/api/internal/stock/reservations", { method: "POST", headers, body: JSON.stringify(payload) });
    assert.equal(replay.status, 200);
    const replayBody = await replay.json() as { reservationReference: string; locationId: string; locationSnapshot: { city: string } };
    assert.equal(replayBody.reservationReference, firstBody.reservationReference);
    assert.equal(replayBody.locationId, firstBody.locationId);
    assert.equal(replayBody.locationSnapshot.city, "Zuba");
    assert.equal(state.getAutomaticLocationSelections(), 1);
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
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId, idempotencyKey, customerId, quantity: 3 }),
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


test("location reservation uses catalogue price and release restores only that location", async () => {
  const state = fakeDatabase({ explicitLocationState: "Katsina", explicitLocationCity: "Katsina", explicitDispatchPoint: "Katsina depot", explicitFreeShipping: false });
  const { server, url } = await start(state.db);
  const headers = { "content-type": "application/json", "x-arftech-stock-service-secret": secret };
  try {
    const reserved = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId, idempotencyKey: "b".repeat(64), customerId, quantity: 2 }),
    });
    assert.equal(reserved.status, 200);
    const body = await reserved.json() as { reservationReference: string; unitPrice: string; locationId: string; locationSnapshot: { state: string; city: string; stockLocation: string; dispatchPoint: string; freeShipping: boolean } };
    assert.equal(body.unitPrice, "1250.00");
    assert.equal(body.locationId, locationId);
    assert.equal(body.locationSnapshot.state, "Katsina");
    assert.equal(body.locationSnapshot.city, "Katsina");
    assert.equal(body.locationSnapshot.dispatchPoint, "Katsina depot");
    assert.equal(body.locationSnapshot.freeShipping, false);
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
        id: locationId, state: "FCT", city: "Zuba",
        stock_location: "Zuba Warehouse", dispatch_point: "Zuba depot",
        unit_price: "1250.00", stock_quantity: 4, free_shipping: true, free_shipping_country: "Nigeria", free_shipping_scope: "country", free_shipping_states: [], free_shipping_lgas: {},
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
    const body = await response.json() as { locations: Array<{id:string;state:string;stockQuantity:number;freeShipping:boolean}> };
    assert.equal(body.locations.length, 1);
    const firstLocation = body.locations[0];
    assert.ok(firstLocation);
    assert.equal(firstLocation.id, locationId);
    assert.equal(firstLocation.state, "FCT");
    assert.equal(firstLocation.stockQuantity, 4);
    assert.equal(firstLocation.freeShipping, true);
  } finally { server.close(); await once(server, "close"); }
});


test("guest reservation uses the explicit approved Zuba dispatch location", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId,
        idempotencyKey: "c".repeat(64), guestTokenHash: "d".repeat(64), quantity: 2 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { locationId: string; locationSnapshot: { state: string; city: string; dispatchPoint: string; freeShipping: boolean } };
    assert.equal(body.locationId, locationId);
    assert.equal(body.locationSnapshot.state, "FCT");
    assert.equal(body.locationSnapshot.city, "Zuba");
    assert.equal(body.locationSnapshot.dispatchPoint, "Zuba depot");
    assert.equal(body.locationSnapshot.freeShipping, true);
    assert.equal(state.getLocationStock(), 4);
    assert.equal(state.getStock(), 8);
  } finally { server.close(); await once(server, "close"); }
});

test("guest reservation selects the authorised Zuba dispatch location when locationId is omitted", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, orderReference: orderId,
        idempotencyKey: "d".repeat(64), guestTokenHash: "c".repeat(64), quantity: 1 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { locationId: string; locationSnapshot: { state: string; city: string; dispatchPoint: string; freeShipping: boolean } };
    assert.equal(body.locationId, locationId);
    assert.equal(body.locationSnapshot.state, "FCT");
    assert.equal(body.locationSnapshot.city, "Zuba");
    assert.equal(body.locationSnapshot.dispatchPoint, "Zuba depot");
    assert.equal(body.locationSnapshot.freeShipping, true);
    assert.equal(state.getLocationStock(), 5);
    assert.equal(state.getStock(), 8);
  } finally { server.close(); await once(server, "close"); }
});

test("guest reservation selects a verified stocked dispatch location outside FCT", async () => {
  const state = fakeDatabase({
    dispatchState: "Kaduna", dispatchCity: "Zaria",
    dispatchPoint: "Zaria dispatch centre", dispatchFreeShipping: false,
  });
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, orderReference: orderId,
        idempotencyKey: "1".repeat(64), guestTokenHash: "2".repeat(64), quantity: 2 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { locationId: string; unitPrice: string; locationSnapshot: { state: string; city: string; dispatchPoint: string; freeShipping: boolean } };
    assert.equal(body.locationId, locationId);
    assert.equal(body.unitPrice, "1250.00");
    assert.equal(body.locationSnapshot.state, "Kaduna");
    assert.equal(body.locationSnapshot.city, "Zaria");
    assert.equal(body.locationSnapshot.dispatchPoint, "Zaria dispatch centre");
    assert.equal(body.locationSnapshot.freeShipping, false);
    assert.equal(state.getLocationStock(), 4);
    assert.equal(state.getStock(), 8);
  } finally { server.close(); await once(server, "close"); }
});

test("guest cannot submit a dispatch location without the private stock-service credential", async () => {
  const state = fakeDatabase();
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId,
        idempotencyKey: "e".repeat(64), guestTokenHash: "f".repeat(64), quantity: 1 }),
    });
    assert.equal(response.status, 401);
    assert.equal(state.getLocationStock(), 6);
    assert.equal(state.reservations.size, 0);
  } finally { server.close(); await once(server, "close"); }
});

test("reservation uses the advertised catalogue price instead of a stale location price", async () => {
  const state = fakeDatabase({ productPrice: "22500.00", locationPrice: "1200.00" });
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId,
        idempotencyKey: "9".repeat(64), guestTokenHash: "8".repeat(64), quantity: 2 }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { unitPrice: string };
    assert.equal(body.unitPrice, "22500.00");
    assert.equal(state.getLocationStock(), 4);
    assert.equal(state.reservations.size, 1);
  } finally { server.close(); await once(server, "close"); }
});

test("reservation rejects a product without a valid catalogue price", async () => {
  const state = fakeDatabase({ productPrice: "0.00" });
  const { server, url } = await start(state.db);
  try {
    const response = await fetch(url + "/api/internal/stock/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arftech-stock-service-secret": secret },
      body: JSON.stringify({ action: "reserve", productId, locationId, orderReference: orderId,
        idempotencyKey: "7".repeat(64), customerId, quantity: 1 }),
    });
    assert.equal(response.status, 404);
    assert.equal(state.getStock(), 8);
    assert.equal(state.getLocationStock(), 6);
    assert.equal(state.reservations.size, 0);
  } finally { server.close(); await once(server, "close"); }
});

test("commit is idempotent and a repeated commit does not mutate the reservation again", async () => {
  let status = "reserved";
  let commitUpdates = 0;
  const database = {
    transaction: async <T>(work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: any[] }> }) => Promise<T>) =>
      work({ query: async (sql: string) => {
        if (sql.includes("SELECT product_id FROM public.catalogue_checkout_stock_reservations")) {
          return { rows: [{ product_id: productId }] };
        }
        if (sql.includes("SELECT id FROM public.catalogue_products")) {
          return { rows: [{ id: productId }] };
        }
        if (sql.includes("SELECT id,product_id,quantity,status,expires_at,location_id")) {
          return { rows: [{ id: orderId, product_id: productId, quantity: 2, status,
            expires_at: new Date(Date.now() + 60_000), location_id: locationId }] };
        }
        if (sql.includes("SET status='committed'")) {
          commitUpdates += 1;
          status = "committed";
          return { rows: [] };
        }
        throw new Error("unexpected query: " + sql);
      } }),
  };
  const { server, url } = await start(database);
  const headers = { "content-type": "application/json", "x-arftech-stock-service-secret": secret };
  try {
    const commit = () => fetch(url + "/api/internal/stock/reservations", {
      method: "POST", headers,
      body: JSON.stringify({ action: "commit", reservationReference: orderId }),
    });
    const first = await commit();
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { status: "committed" });
    const second = await commit();
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { status: "committed" });
    assert.equal(status, "committed");
    assert.equal(commitUpdates, 1);
  } finally { server.close(); await once(server, "close"); }
});
