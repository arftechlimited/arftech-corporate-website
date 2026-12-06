import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { createStoreFulfilmentRouter, nairaToKobo } from "./routes.js";

const orderId = "11111111-1111-4111-8111-111111111111";

async function withServer(
  router: ReturnType<typeof createStoreFulfilmentRouter>,
  roles: Array<"super_admin"|"executive"|"division_lead"|"project_manager"|"finance"|"staff"|"client_partner"> = ["super_admin"],
  run: (base: string) => Promise<void>,
) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.principal = { subject: "staff-e2e", roles, divisionIds: [], projectIds: [] };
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

test("naira fee conversion uses exact integer kobo", () => {
  assert.equal(nairaToKobo("12.50"), 1250);
  assert.equal(nairaToKobo("100"), 10000);
  assert.throws(() => nairaToKobo("0"));
  assert.throws(() => nairaToKobo("1.001"));
});

test("staff delivery queue proxy authenticates and returns pending orders", async () => {
  let headers: Headers | undefined;
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "x".repeat(48),
    fetcher: async (_input, init) => {
      headers = new Headers(init?.headers);
      return new Response(JSON.stringify({orders:[{id:orderId,checkout_type:"guest"}]}), {status:200});
    },
  });
  await withServer(router, ["staff"], async base => {
    const response = await fetch(base + "/api/store-fulfilment/orders");
    assert.equal(response.status, 200);
    const data = await response.json() as {orders:Array<{id:string}>};
    assert.equal(data.orders[0].id, orderId);
  });
  assert.equal(headers?.get("x-arftech-store-operations-secret"), "x".repeat(48));
});

test("staff can issue a guest quote in kobo and only claim evidence-backed ETA", async () => {
  let calledUrl = "";
  let sent: Record<string, unknown> = {};
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "y".repeat(48),
    fetcher: async (input, init) => {
      calledUrl = String(input);
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({order:{id:orderId,delivery_quote_status:"quoted"}}), {status:200});
    },
  });
  await withServer(router, ["division_lead"], async base => {
    const response = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"guest",amountNaira:"12.50",provider:"ARFTECH Logistics",service:"Standard",eta:"2 days",etaEvidence:"carrier-ref-2026",validForMinutes:30}),
    });
    assert.equal(response.status, 200);
  });
  assert.equal(calledUrl, "https://api.arftech.com.ng/api/internal/store/orders/" + orderId + "/delivery-quote");
  assert.equal(sent.amountKobo, 1250);
  assert.equal(sent.etaVerified, true);
  assert.equal(sent.etaEvidence, "carrier-ref-2026");
});

test("staff customer quote uses authenticated-order route; ETA without evidence is rejected", async () => {
  let calledUrl = "";
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "z".repeat(48),
    fetcher: async input => {
      calledUrl = String(input);
      return new Response(JSON.stringify({order:{id:orderId}}), {status:200});
    },
  });
  await withServer(router, ["super_admin"], async base => {
    const invalid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express",eta:"tomorrow"}),
    });
    assert.equal(invalid.status,400);
    const valid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express"}),
    });
    assert.equal(valid.status,200);
  });
  assert.equal(calledUrl, "https://api.arftech.com.ng/api/internal/store/customer-orders/" + orderId + "/delivery-quote");
});

test("non-fulfilment role and missing operations secret fail closed", async () => {
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "",
  });
  await withServer(router, ["client_partner"], async base => {
    const forbidden = await fetch(base + "/api/store-fulfilment/orders");
    assert.equal(forbidden.status,403);
  });
  await withServer(router, ["staff"], async base => {
    const unavailable = await fetch(base + "/api/store-fulfilment/orders");
    assert.equal(unavailable.status,503);
  });
});
