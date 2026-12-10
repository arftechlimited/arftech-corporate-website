import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createSupplierCatalogueRouter } from "./supplier-catalogue-router.js";
import type { AuthenticatedPrincipal } from "../security/principal.js";

const admin: AuthenticatedPrincipal = { subject: "admin", roles: ["super_admin"], divisionIds: [], projectIds: [], organisationId: "arftech" };
const ordinary: AuthenticatedPrincipal = { subject: "staff", roles: ["division_lead"], divisionIds: [], projectIds: [], organisationId: "arftech" };

async function withServer(router: express.Router, principal: AuthenticatedPrincipal | undefined, run: (url: string) => Promise<void>) {
  const app = express();
  if (principal) app.use((req, _res, next) => { req.principal = principal as never; next(); });
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.close(); await once(server, "close"); }
}

test("supplier catalogue is restricted to super-admin", async () => {
  await withServer(createSupplierCatalogueRouter("secret"), ordinary, async url => {
    const response = await fetch(url + "/admin/supplier-catalogue");
    assert.equal(response.status, 403);
  });
});

test("catalogue refresh performs only authenticated GET requests and omits supplier account identity", async () => {
  const methods: string[] = [];
  const urls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    methods.push(init?.method ?? "GET");
    urls.push(String(input));
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer hidden-token");
    return new Response(JSON.stringify({
      status: "success",
      user: { name: "Do not expose", email: "private@example.com" },
      data: { plans: [{
        name: "MTN 1GB", price: 300, code: "mtn-1gb", status: "enabled",
        customer_email: "customer@example.com", account_number: "1234567890",
        nested_private: { access_token: "supplier-private-token" },
      }] },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await withServer(createSupplierCatalogueRouter("hidden-token", fetcher), admin, async url => {
    const response = await fetch(url + "/admin/supplier-catalogue");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json() as { sources: Array<{ status: string; items: Array<Record<string, unknown>> }> };
    assert.equal(body.sources.length, 11);
    assert.ok(body.sources.every(source => source.status === "available" && source.items.length === 1));
    assert.equal(JSON.stringify(body).includes("private@example.com"), false);
    assert.equal(JSON.stringify(body).includes("Do not expose"), false);
    assert.equal(JSON.stringify(body).includes("customer@example.com"), false);
    assert.equal(JSON.stringify(body).includes("1234567890"), false);
    assert.equal(JSON.stringify(body).includes("supplier-private-token"), false);
    const firstSource = body.sources.at(0);
    assert.ok(firstSource, "first supplier source should exist");
    const firstItem = firstSource.items.at(0);
    assert.ok(firstItem, "first supplier item should exist");
    assert.deepEqual(firstItem, {
      name: "MTN 1GB", price: 300, code: "mtn-1gb", status: "enabled",
    });
  });
  assert.equal(methods.length, 11);
  assert.ok(methods.every(method => method === "GET"));
  assert.equal(urls.length, 11);
});

test("missing supplier key is reported without making outbound requests", async () => {
  let called = false;
  const fetcher: typeof fetch = async () => { called = true; throw new Error("must not call"); };
  await withServer(createSupplierCatalogueRouter(undefined, fetcher), admin, async url => {
    const response = await fetch(url + "/admin/supplier-catalogue");
    const body = await response.json() as { sources: Array<{ status: string }> };
    assert.equal(response.status, 200);
    assert.ok(body.sources.every(source => source.status === "not_configured"));
    assert.equal(called, false);
  });
});
