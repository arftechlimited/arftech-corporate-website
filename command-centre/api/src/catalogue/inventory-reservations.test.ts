import assert from "node:assert/strict";
import { after, test } from "node:test";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createPublicCatalogueRouter } from "./routes.js";

const secret = "arftech-inventory-reservation-test-secret-0123456789";
const orderId = "9b9b9b9b-1111-4111-8111-111111111111";
const productId = "8a8a8a8a-2222-4222-8222-222222222222";

async function start(database: unknown) {
  const app = express();
  app.use(express.json());
  app.use("/public", createPublicCatalogueRouter(database as never, "arftech-limited"));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}` };
}

after(() => { delete process.env.STORE_INVENTORY_RESERVATION_TOKEN; });

test("inventory reservation endpoint rejects requests without the service credential", async () => {
  delete process.env.STORE_INVENTORY_RESERVATION_TOKEN;
  const database = { query: async () => ({ rows: [] }), transaction: async () => { throw new Error("must_not_run"); } };
  const { server, url } = await start(database);
  try {
    const response = await fetch(url + "/public/catalogue/reservations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "reserve", orderId, items: [{ productId, quantity: 1 }] }),
    });
    assert.equal(response.status, 401);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("inventory reservation endpoint creates an idempotent reservation under a product row lock", async () => {
  process.env.STORE_INVENTORY_RESERVATION_TOKEN = secret;
  const statements: string[] = [];
  const database = {
    query: async (sql: string) => {
      if (sql.includes("SELECT id FROM organisations")) return { rows: [{ id: "7b7b7b7b-3333-4333-8333-333333333333" }] };
      throw new Error("unexpected_top_level_query");
    },
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("FROM catalogue_products") && sql.includes("FOR UPDATE")) {
          return { rows: [{ id: productId, stock_quantity: 5, workflow_status: "approved", verified: true, is_published: true, payment_enabled: true }] };
        }
        if (sql.includes("FROM store_inventory_reservations") && sql.includes("FOR UPDATE")) return { rows: [] };
        if (sql.includes("SUM(quantity)")) return { rows: [{ quantity: 1 }] };
        if (sql.includes("INSERT INTO store_inventory_reservations")) return { rows: [] };
        if (sql.includes("INSERT INTO store_inventory_reservation_events")) return { rows: [] };
        throw new Error("unexpected_transaction_query");
      } }),
  };
  const { server, url } = await start(database);
  try {
    const response = await fetch(url + "/public/catalogue/reservations", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + secret },
      body: JSON.stringify({ action: "reserve", orderId, items: [{ productId, quantity: 2 }] }),
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { status: string; reservations: Array<{ quantity: number; status: string }> };
    assert.equal(body.status, "reserved");
    assert.equal(body.reservations[0]?.quantity, 2);
    assert.equal(body.reservations[0]?.status, "reserved");
    assert.ok(statements.some(sql => sql.includes("FOR UPDATE")));
  } finally {
    server.close();
    await once(server, "close");
  }
});
