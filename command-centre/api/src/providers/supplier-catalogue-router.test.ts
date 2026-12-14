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

test("supplier diagnostic is restricted to super-admin", async () => {
  await withServer(createSupplierCatalogueRouter("secret"), ordinary, async url => {
    const response = await fetch(url + "/admin/supplier-catalogue");
    assert.equal(response.status, 403);
  });
});

test("diagnostic checks prices and only the four direct-data networks using authenticated GET requests", async () => {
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
    const body = await response.json() as { credential: { configured: boolean; status: string }; sources: Array<{ status: string; diagnosticCode: string; items: Array<Record<string, unknown>> }> };
    assert.deepEqual(body.credential, { configured: true, status: "accepted" });
    assert.equal(body.sources.length, 5);
    assert.ok(body.sources.every(source => source.status === "available" && source.diagnosticCode === "available" && source.items.length === 1));
    assert.equal(JSON.stringify(body).includes("private@example.com"), false);
    assert.equal(JSON.stringify(body).includes("Do not expose"), false);
    assert.equal(JSON.stringify(body).includes("customer@example.com"), false);
    assert.equal(JSON.stringify(body).includes("1234567890"), false);
    assert.equal(JSON.stringify(body).includes("supplier-private-token"), false);
    const mtnSource = body.sources[1];
    assert.ok(mtnSource);
    const mtnPlan = mtnSource.items[0];
    assert.ok(mtnPlan);
    assert.deepEqual(mtnPlan, { name: "MTN 1GB", price: 300, code: "mtn-1gb", status: "enabled" });
  });
  assert.equal(methods.length, 5);
  assert.ok(methods.every(method => method === "GET"));
  assert.ok(urls.some(url => url.endsWith("/prices")));
  for (const network of ["mtn-data", "airtel-data", "glo-data", "etisalat-data"]) {
    assert.ok(urls.some(url => url.includes("/data/variations?network=" + network)));
  }
  assert.ok(urls.every(url => !url.includes("/sme-data")));
});

test("credential diagnostic identifies rejected authentication without exposing supplier response bodies", async () => {
  const fetcher: typeof fetch = async () => new Response("private supplier error", { status: 401 });
  await withServer(createSupplierCatalogueRouter("bad-token", fetcher), admin, async url => {
    const response = await fetch(url + "/admin/supplier-catalogue");
    const body = await response.json() as { credential: { status: string }; sources: Array<{ diagnosticCode: string; httpStatus: number }> };
    assert.equal(body.credential.status, "rejected");
    assert.ok(body.sources.every(source => source.diagnosticCode === "authentication_rejected" && source.httpStatus === 401));
    assert.equal(JSON.stringify(body).includes("private supplier error"), false);
  });
});

test("missing supplier key is reported without making outbound requests", async () => {
  let called = false;
  const fetcher: typeof fetch = async () => { called = true; throw new Error("must not call"); };
  await withServer(createSupplierCatalogueRouter(undefined, fetcher), admin, async url => {
    const response = await fetch(url + "/admin/supplier-catalogue");
    const body = await response.json() as { credential: { configured: boolean; status: string }; sources: Array<{ status: string; diagnosticCode: string }> };
    assert.equal(response.status, 200);
    assert.deepEqual(body.credential, { configured: false, status: "not_configured" });
    assert.ok(body.sources.every(source => source.status === "not_configured" && source.diagnosticCode === "not_configured"));
    assert.equal(called, false);
  });
});
