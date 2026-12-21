import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { createCatalogueInventoryBatchRouter } from "./inventory-batches.js";

const id = "11111111-1111-4111-8111-111111111111";
const locationId = "22222222-2222-4222-8222-222222222222";

async function withServer(
  router: ReturnType<typeof createCatalogueInventoryBatchRouter>,
  run: (base: string) => Promise<void>,
  roles: Array<"super_admin"|"executive"|"division_lead"|"staff"|"client_partner"> = ["staff"],
) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.principal = { subject: "batch-test-operator", roles, divisionIds: [], projectIds: [] };
    next();
  });
  app.use("/api", router);
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test_server_address_unavailable");
  try { await run("http://127.0.0.1:" + address.port); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test("batch registration records traceability without changing location stock", async () => {
  let sql = "";
  let values: readonly unknown[] = [];
  const database = { query: async <Row = Record<string, unknown>>(statement: string, params: readonly unknown[] = []): Promise<{rows:Row[]}> => {
    sql = statement; values = params;
    return { rows: [{ id, product_id: id, location_id: locationId, lot_number: "LOT-2026-01", received_quantity: 25, status: "pending_verification" }] as Row[] };
  }};
  const router = createCatalogueInventoryBatchRouter(database);
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/inventory-batches", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        productId: id, locationId, lotNumber: "LOT-2026-01", supplierName: "Verified Supplier",
        manufacturedOn: "2026-11-01", expiresOn: "2027-11-01", receivedQuantity: 25,
        reason: "Supplier delivery recorded for traceability",
      }),
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as {batch:{status:string};stockQuantityChanged:boolean};
    assert.equal(payload.batch.status, "pending_verification");
    assert.equal(payload.stockQuantityChanged, false);
  });
  assert.match(sql, /catalogue_product_inventory_batches/);
  assert.match(sql, /catalogue_product_inventory_batch_audit/);
  assert.doesNotMatch(sql, /UPDATE public\.catalogue_product_locations/);
  assert.equal(values[0], id);
  assert.equal(values[1], locationId);
  assert.equal(values[7], 25);
});

test("batch registration rejects invalid dates before writing", async () => {
  let writes = 0;
  const database = { query: async <Row = Record<string, unknown>>(): Promise<{rows:Row[]}> => { writes++; return {rows:[]}; }};
  await withServer(createCatalogueInventoryBatchRouter(database), async base => {
    const response = await fetch(base + "/api/store-fulfilment/inventory-batches", {
      method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({productId:id,locationId,lotNumber:"LOT-X",receivedQuantity:3,
        manufacturedOn:"2027-03-01",expiresOn:"2027-02-01",reason:"Supplier lot dates are inconsistent"}),
    });
    assert.equal(response.status,400);
  });
  assert.equal(writes,0);
});

test("only senior approvers can verify batches and the decision is audited", async () => {
  let sql = "";
  const database = { query: async <Row = Record<string, unknown>>(statement:string):Promise<{rows:Row[]}> => {
    sql = statement;
    return {rows:[{id,status:"verified",verified_by:"batch-test-operator"}] as Row[]};
  }};
  const router = createCatalogueInventoryBatchRouter(database);
  await withServer(router, async base => {
    const denied = await fetch(base + "/api/store-fulfilment/inventory-batches/" + id + "/decision", {
      method:"PATCH",headers:{"content-type":"application/json"},
      body:JSON.stringify({status:"verified",reason:"Supplier documentation and lot dates checked"}),
    });
    assert.equal(denied.status,403);
  }, ["staff"]);
  assert.equal(sql, "");
  await withServer(router, async base => {
    const approved = await fetch(base + "/api/store-fulfilment/inventory-batches/" + id + "/decision", {
      method:"PATCH",headers:{"content-type":"application/json"},
      body:JSON.stringify({status:"verified",reason:"Supplier documentation and lot dates checked"}),
    });
    assert.equal(approved.status,200);
  }, ["executive"]);
  assert.match(sql, /expires_on >= CURRENT_DATE/);
  assert.match(sql, /catalogue_product_inventory_batch_audit/);
});

test("batch listing is staff-only and supports product and location filters", async () => {
  let values: readonly unknown[] = [];
  const database = { query: async <Row = Record<string, unknown>>(_sql:string, params:readonly unknown[]=[]):Promise<{rows:Row[]}> => {
    values = params;
    return {rows:[{id,lot_number:"LOT-A"}] as Row[]};
  }};
  const router = createCatalogueInventoryBatchRouter(database);
  await withServer(router, async base => {
    const denied = await fetch(base + "/api/store-fulfilment/inventory-batches");
    assert.equal(denied.status,403);
  }, ["client_partner"]);
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/inventory-batches?productId=" + id + "&locationId=" + locationId);
    assert.equal(response.status,200);
  }, ["staff"]);
  assert.deepEqual(values,[id,locationId]);
});
