import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { exportPKCS8, generateKeyPair, importSPKI, jwtVerify, exportSPKI } from "jose";
import { createPartnerStaffActionsProxyRouter, parsePartnerStaffActionBody } from "./staff-actions-proxy.js";
import { PARTNER_STAFF_ASSERTION_AUDIENCE, PARTNER_STAFF_ASSERTION_ISSUER, PARTNER_STAFF_ASSERTION_PURPOSE } from "../security/partner-network-staff-assertion.js";
import type { AuthenticatedPrincipal } from "../security/principal.js";

const territoryId = "11111111-1111-4111-8111-111111111111";
const applicationId = "33333333-3333-4333-8333-333333333333";
const superAdmin: AuthenticatedPrincipal = { subject: "staff-subject-1", organisationId: "arftech-org-1", roles: ["super_admin"], divisionIds: [], projectIds: [] };

async function withServer(router: express.Router, principal: AuthenticatedPrincipal | undefined, run: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.principal = principal; next(); });
  app.use("/staff-actions", router);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not bind a TCP port");
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test("Partner Network staff proxy accepts only a scoped application read", () => {
  assert.deepEqual(parsePartnerStaffActionBody({ action: "application.read", targetTerritoryId: territoryId }), { action: "application.read", targetTerritoryId: territoryId });
});
test("Partner Network staff proxy accepts a complete application review", () => {
  assert.deepEqual(parsePartnerStaffActionBody({ action: "application.review", targetTerritoryId: territoryId, applicationId, decision: "approve", reason: "Identity verification completed" }), { action: "application.review", targetTerritoryId: territoryId, applicationId, decision: "approve", reason: "Identity verification completed" });
});
test("Partner Network staff proxy rejects browser-supplied identity and unknown fields", () => {
  assert.equal(parsePartnerStaffActionBody({ action: "application.read", targetTerritoryId: territoryId, staffSubject: "forged-subject" }), null);
});
test("Partner Network staff proxy rejects malformed territory, decision and review reason", () => {
  assert.equal(parsePartnerStaffActionBody({ action: "application.read", targetTerritoryId: "not-a-uuid" }), null);
  assert.equal(parsePartnerStaffActionBody({ action: "application.review", targetTerritoryId: territoryId, applicationId, decision: "activate", reason: "not allowed" }), null);
  assert.equal(parsePartnerStaffActionBody({ action: "application.review", targetTerritoryId: territoryId, applicationId, decision: "reject", reason: "short" }), null);
});
test("Partner Network staff proxy denies requests without an authenticated principal", async () => {
  const router = createPartnerStaffActionsProxyRouter({ platformFetch: async () => { throw new Error("must not call upstream"); } });
  await withServer(router, undefined, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }) });
    assert.equal(response.status, 401);
  });
});
test("Partner Network staff proxy denies non-Super Admin roles before upstream", async () => {
  const router = createPartnerStaffActionsProxyRouter({ platformFetch: async () => { throw new Error("must not call upstream"); } });
  await withServer(router, { ...superAdmin, roles: ["finance"] }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }) });
    assert.equal(response.status, 403);
  });
});
test("Partner Network staff proxy signs authenticated identity and forwards only validated action", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const publicKeyPem = await exportSPKI(publicKey);
  let calls = 0;
  const router = createPartnerStaffActionsProxyRouter({
    privateKeyPem,
    platformFetch: async (input) => {
      calls += 1;
      const request = new Request(input);
      assert.equal(request.method, "POST");
      assert.equal(new URL(request.url).pathname, "/api/internal/partner-network/staff-actions");
      assert.equal(request.headers.has("cookie"), false);
      assert.equal(request.headers.has("authorization"), false);
      assert.deepEqual([...request.headers.keys()].sort(), ["content-type", "x-arftech-partner-staff-assertion"]);
      const token = request.headers.get("x-arftech-partner-staff-assertion");
      assert.ok(token);
      const { payload } = await jwtVerify(token, await importSPKI(publicKeyPem, "RS256"), { issuer: PARTNER_STAFF_ASSERTION_ISSUER, audience: PARTNER_STAFF_ASSERTION_AUDIENCE, algorithms: ["RS256"] });
      assert.equal(payload.sub, superAdmin.subject);
      assert.equal(payload.organisation_id, superAdmin.organisationId);
      assert.deepEqual(payload.roles, ["super_admin"]);
      assert.equal(payload.purpose, PARTNER_STAFF_ASSERTION_PURPOSE);
      assert.deepEqual(await request.json(), { action: "application.read", targetTerritoryId: territoryId });
      return Response.json({ applications: [] });
    },
  });
  await withServer(router, superAdmin, async (baseUrl) => {
    const rejected = await fetch(`${baseUrl}/staff-actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId, staffSubject: "attacker-controlled" }) });
    assert.equal(rejected.status, 400);
    assert.equal(calls, 0);
    const accepted = await fetch(`${baseUrl}/staff-actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }) });
    assert.equal(accepted.status, 200);
    assert.deepEqual(await accepted.json(), { applications: [] });
    assert.equal(calls, 1);
  });
});

test("Partner Network staff proxy applies a bounded upstream request and rejects non-JSON responses", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  let receivedSignal: AbortSignal | undefined;
  const router = createPartnerStaffActionsProxyRouter({
    privateKeyPem,
    platformFetch: async (input) => {
      const request = new Request(input);
      receivedSignal = request.signal;
      return new Response("not-json", { headers: { "content-type": "text/plain" } });
    },
  });
  await withServer(router, superAdmin, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }),
    });
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { error: "partner_staff_upstream_invalid_response" });
    assert.ok(receivedSignal);
    assert.equal(receivedSignal.aborted, false);
  });
});

test("Partner Network staff proxy rejects oversized upstream JSON responses", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const router = createPartnerStaffActionsProxyRouter({
    privateKeyPem,
    platformFetch: async () => new Response("x".repeat(1_048_577), {
      headers: { "content-type": "application/json" },
    }),
  });
  await withServer(router, superAdmin, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }),
    });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "partner_staff_upstream_response_too_large" });
  });
});

test("Partner Network staff proxy rejects malformed JSON even with a JSON content type", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const router = createPartnerStaffActionsProxyRouter({
    privateKeyPem,
    platformFetch: async () => new Response("{broken", {
      headers: { "content-type": "application/json; charset=utf-8" },
    }),
  });
  await withServer(router, superAdmin, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }),
    });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "partner_staff_upstream_invalid_response" });
  });
});

test("Partner Network staff proxy fails closed when the private Platform binding is absent", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  let calls = 0;
  const router = createPartnerStaffActionsProxyRouter({
    privateKeyPem,
    platformFetch: undefined,
  });
  await withServer(router, superAdmin, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { error: "partner_staff_proxy_unavailable" });
    assert.equal(calls, 0);
  });
});

test("Partner Network staff proxy fails closed when its signing key is absent", async () => {
  let calls = 0;
  const router = createPartnerStaffActionsProxyRouter({
    platformFetch: async () => {
      calls += 1;
      throw new Error("must not call upstream without a signing key");
    },
    privateKeyPem: undefined,
  });
  await withServer(router, superAdmin, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/staff-actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "application.read", targetTerritoryId: territoryId }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { error: "partner_staff_proxy_unavailable" });
    assert.equal(calls, 0);
  });
});
