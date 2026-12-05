import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createInternalStockReservationRouter } from "./routes.js";

const customerId = "11111111-1111-4111-8111-111111111111";
const reservationId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";
const organisationId = "44444444-4444-4444-8444-444444444444";
const previousSecret = process.env.INTERNAL_STOCK_SERVICE_SECRET;

before(() => { process.env.INTERNAL_STOCK_SERVICE_SECRET = "route-test-secret-that-is-long-enough-123456"; });
after(() => {
  if (previousSecret === undefined) delete process.env.INTERNAL_STOCK_SERVICE_SECRET;
  else process.env.INTERNAL_STOCK_SERVICE_SECRET = previousSecret;
});

async function runMissingProductCase(action: "release" | "commit") {
  const statements: string[] = [];
  const expiredAt = action === "commit" ? new Date(Date.now() - 60_000).toISOString() : new Date(Date.now() + 60_000).toISOString();
  const database = {
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<unknown>) =>
      work({ query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes("SELECT id,product_id,organisation_id,quantity,status,expires_at")) {
          return { rows: [{ id: reservationId, product_id: productId, organisation_id: organisationId, quantity: 2, status: "reserved", expires_at: expiredAt }] };
        }
        if (sql.includes("UPDATE catalogue_products")) return { rows: [] };
        if (sql.includes("UPDATE catalogue_stock_reservations")) return { rows: [{ id: reservationId }] };
        throw new Error("unexpected query");
      } }),
  };
  const app = express();
  app.use(express.json());
  app.use(createInternalStockReservationRouter(database as never));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/internal/stock/reservations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-arftech-stock-service-secret": process.env.INTERNAL_STOCK_SERVICE_SECRET!,
      },
      body: JSON.stringify({ action, reservationReference: reservationId, customerId }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "stock_reservation_temporarily_unavailable" });
    assert.equal(statements.filter(sql => sql.includes("UPDATE catalogue_products")).length, 1);
    assert.equal(statements.some(sql => sql.includes("UPDATE catalogue_stock_reservations")), false,
      "reservation status must not change when the product stock restoration updates zero rows");
    assert.match(statements.find(sql => sql.includes("UPDATE catalogue_products"))!, /organisation_id=\$3::uuid/);
  } finally {
    server.close();
    await once(server, "close");
  }
}

test("release route rolls back when the product is missing or belongs to another organisation", async () => {
  await runMissingProductCase("release");
});

test("expired commit route rolls back when the product is missing or belongs to another organisation", async () => {
  await runMissingProductCase("commit");
});
