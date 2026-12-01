import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createPublicCatalogueRouter } from "./routes.js";

const product = {
  id: "9b9b9b9b-1111-4111-8111-111111111111",
  category: "ICT infrastructure",
  name: "Enterprise network switch",
  description: "Managed network switch for enterprise connectivity.",
  specifications: { ports: 24 },
  image_urls: ["https://cdn.example.com/switch.jpg"],
  video_url: null,
  brochure_url: "https://cdn.example.com/switch.pdf",
  price: "250000.00",
  currency: "NGN",
  availability: "in_stock",
  verified: true,
  payment_enabled: true,
  workflow_status: "approved",
  is_published: true,
  created_at: "2026-11-30T10:00:00.000Z",
  updated_at: "2026-11-30T11:00:00.000Z",
};

async function startServer(database: unknown) {
  const app = express();
  app.use("/public", createPublicCatalogueRouter(database as never));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}` };
}

test("public catalogue returns only the configured tenant's approved product projection", async () => {
  let queryText = "";
  let queryValues: readonly unknown[] = [];
  const database = {
    query: async (sql: string, values: readonly unknown[]) => {
      queryText = sql;
      queryValues = values;
      return { rows: [product] };
    },
    transaction: async () => { throw new Error("not used"); },
  };
  const { server, url } = await startServer(database);
  try {
    const response = await fetch(url + "/public/catalogue/products");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") || "", /max-age=60/);
    const body = await response.json() as { products: Array<Record<string, unknown>> };
    assert.equal(body.products.length, 1);
    const firstProduct = body.products[0];
    assert.ok(firstProduct);
    assert.equal(firstProduct.name, product.name);
    assert.deepEqual(firstProduct.imageUrls, product.image_urls);
    assert.equal(firstProduct.paymentEnabled, true);
    assert.match(queryText, /workflow_status='approved'/);
    assert.match(queryText, /is_published=true/);
    assert.deepEqual(queryValues, ["arftech-limited"]);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public catalogue fails closed when the database is unavailable", async () => {
  const database = {
    query: async () => { throw new Error("database unavailable"); },
    transaction: async () => { throw new Error("not used"); },
  };
  const { server, url } = await startServer(database);
  try {
    const response = await fetch(url + "/public/catalogue/products");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "public_catalogue_temporarily_unavailable" });
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public catalogue returns service unavailable when not configured", async () => {
  const { server, url } = await startServer(undefined);
  try {
    const response = await fetch(url + "/public/catalogue/products");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "catalogue_not_configured" });
  } finally {
    server.close();
    await once(server, "close");
  }
});
