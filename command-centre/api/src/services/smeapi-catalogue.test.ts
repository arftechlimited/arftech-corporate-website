import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createSmeapiCatalogueRouter } from "./smeapi-catalogue.js";

async function startServer(router: express.RequestHandler) {
  const app = express();
  app.use("/public", router);
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}/public/services` };
}

test("catalogue route fails closed when SMEAPI is not configured", async () => {
  const { server, baseUrl } = await startServer(createSmeapiCatalogueRouter());
  try {
    const response = await fetch(baseUrl + "/catalogue");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "service_catalogue_not_configured" });
    assert.equal(response.headers.get("cache-control"), "no-store");
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("catalogue route checks provider with server-side token without exposing supplier payload", async () => {
  let requestedUrl = "";
  let authorization = "";
  const fetcher: typeof fetch = async (input, init) => {
    requestedUrl = String(input);
    authorization = new Headers(init?.headers).get("Authorization") || "";
    return new Response(JSON.stringify({ providers: [{ code: "demo" }] }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  const { server, baseUrl } = await startServer(createSmeapiCatalogueRouter("server-secret", fetcher));
  try {
    const response = await fetch(baseUrl + "/catalogue");
    assert.equal(response.status, 200);
    assert.equal(requestedUrl, "https://smeapi.com.ng/api/catalog/");
    assert.equal(authorization, "Token server-secret");
    assert.match(response.headers.get("cache-control") || "", /max-age=120/);
    const body = await response.json() as { source: string; available: boolean; fetchedAt: string; catalogue?: unknown };
    assert.equal(body.source, "smeapi");
    assert.equal(body.available, true);
    assert.equal("catalogue" in body, false);
    assert.ok(Number.isFinite(Date.parse(body.fetchedAt)));
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("data plans route checks the documented endpoint without exposing supplier plan payload", async () => {
  let requestedUrl = "";
  const fetcher: typeof fetch = async input => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ plans: [{ id: 123, amount: 500 }]}), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  const { server, baseUrl } = await startServer(createSmeapiCatalogueRouter("server-secret", fetcher));
  try {
    const response = await fetch(baseUrl + "/data-plans");
    assert.equal(response.status, 200);
    assert.equal(requestedUrl, "https://smeapi.com.ng/api/dataplans/");
    const body = await response.json() as { available: boolean; plans?: unknown };
    assert.equal(body.available, true);
    assert.equal("plans" in body, false);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("provider failures are normalized and do not leak provider details", async () => {
  const fetcher: typeof fetch = async () => new Response("private provider error", { status: 401 });
  const { server, baseUrl } = await startServer(createSmeapiCatalogueRouter("server-secret", fetcher));
  try {
    const response = await fetch(baseUrl + "/catalogue");
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "service_catalogue_temporarily_unavailable" });
    assert.equal(response.headers.get("cache-control"), "no-store");
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("non-object provider payloads are rejected", async () => {
  const fetcher: typeof fetch = async () => new Response(JSON.stringify(["unexpected"]), {
    status: 200, headers: { "Content-Type": "application/json" },
  });
  const { server, baseUrl } = await startServer(createSmeapiCatalogueRouter("server-secret", fetcher));
  try {
    const response = await fetch(baseUrl + "/catalogue");
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "service_catalogue_temporarily_unavailable" });
  } finally {
    server.close();
    await once(server, "close");
  }
});
