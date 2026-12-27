import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { exportPKCS8, generateKeyPair, importSPKI, jwtVerify } from "jose";
import {
  createIdFinderStaffMetadataProxyRouter,
  parseIdFinderStaffMetadataAction,
} from "./idfinder-staff-metadata-proxy.js";
import {
  IDFINDER_STAFF_ASSERTION_AUDIENCE,
  IDFINDER_STAFF_ASSERTION_ISSUER,
  IDFINDER_STAFF_ASSERTION_PURPOSE,
} from "../security/idfinder-staff-assertion.js";
import type { AuthenticatedPrincipal } from "../security/principal.js";

const customerSubject = "customer-subject-synthetic-001";
const internalServiceSecret = "synthetic-service-secret-value-with-32-chars-minimum";
const staff: AuthenticatedPrincipal = {
  subject: "staff-subject-synthetic-001",
  organisationId: "arftech-org-synthetic",
  roles: ["staff"],
  divisionIds: [],
  projectIds: [],
};

async function withServer(
  router: express.Router,
  principal: AuthenticatedPrincipal | undefined,
  run: (baseUrl: string) => Promise<void>,
) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.principal = principal; next(); });
  app.use("/metadata", router);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not bind");
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test("parser accepts only the three metadata actions", () => {
  assert.deepEqual(parseIdFinderStaffMetadataAction({ action: "policy.read" }), { action: "policy.read" });
  assert.deepEqual(parseIdFinderStaffMetadataAction({ action: "workflow_metadata.read", customerSubject, service: "nin" }), { action: "workflow_metadata.read", customerSubject, service: "nin" });
  assert.deepEqual(parseIdFinderStaffMetadataAction({ action: "consent_support.read", customerSubject, service: "bvn" }), { action: "consent_support.read", customerSubject, service: "bvn" });
});

test("parser rejects identity values, extra fields and malformed customer scope", () => {
  assert.equal(parseIdFinderStaffMetadataAction({ action: "policy.read", customerSubject }), null);
  assert.equal(parseIdFinderStaffMetadataAction({ action: "workflow_metadata.read", customerSubject, service: "nin", nin: "00000000000" }), null);
  assert.equal(parseIdFinderStaffMetadataAction({ action: "workflow_metadata.read", customerSubject: " ", service: "nin" }), null);
  assert.equal(parseIdFinderStaffMetadataAction({ action: "workflow_metadata.read", customerSubject, service: "airtime" }), null);
  assert.equal(parseIdFinderStaffMetadataAction({ action: "nin.lookup", number: "00000000000" }), null);
});

test("proxy rejects requests without authenticated staff before upstream", async () => {
  let calls = 0;
  const router = createIdFinderStaffMetadataProxyRouter({ platformFetch: async () => { calls++; return Response.json({}); } });
  await withServer(router, undefined, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/metadata`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "policy.read" }) });
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  });
});

test("proxy signs verified staff identity and sends only a validated metadata action", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const publicKeyPem = await (await import("jose")).exportSPKI(publicKey);
  let calls = 0;
  const router = createIdFinderStaffMetadataProxyRouter({
    privateKeyPem,
    internalServiceSecret,
    platformFetch: async (input) => {
      calls++;
      const request = new Request(input);
      assert.equal(new URL(request.url).pathname, "/api/internal/idfinder/staff/authorize");
      assert.equal(request.redirect, "error");
      assert.equal(request.headers.has("cookie"), false);
      assert.equal(request.headers.has("authorization"), false);
      assert.deepEqual([...request.headers.keys()].sort(), ["content-type", "x-arftech-idfinder-service-secret", "x-arftech-idfinder-staff-assertion"]);
      assert.equal(request.headers.get("x-arftech-idfinder-service-secret"), internalServiceSecret);
      const token = request.headers.get("x-arftech-idfinder-staff-assertion");
      assert.ok(token);
      const { payload } = await jwtVerify(token, await importSPKI(publicKeyPem, "RS256"), {
        algorithms: ["RS256"],
        issuer: IDFINDER_STAFF_ASSERTION_ISSUER,
        audience: IDFINDER_STAFF_ASSERTION_AUDIENCE,
      });
      assert.equal(payload.sub, staff.subject);
      assert.equal(payload.organisation_id, staff.organisationId);
      assert.equal(payload.purpose, IDFINDER_STAFF_ASSERTION_PURPOSE);
      assert.equal("roles" in payload, false);
      assert.equal("customerSubject" in payload, false);
      const body = await request.json() as Record<string, unknown>;
      assert.equal(body.action, "workflow_metadata.read");
      assert.equal(body.customerSubject, customerSubject);
      assert.equal(body.service, "nin");
      assert.equal(typeof body.requestId, "string");
      return Response.json({
        allowed: true,
        action: "workflow_metadata.read",
        permission: "idfinder.workflow_metadata.read",
        requestId: body.requestId,
        customerSubject,
        service: "nin",
      });
    },
  });
  await withServer(router, staff, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/metadata`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "workflow_metadata.read", customerSubject, service: "nin" }) });
    assert.equal(response.status, 200);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(body.allowed, true);
    assert.equal("nin" in body, false);
    assert.equal("bvn" in body, false);
    assert.equal(calls, 1);
  });
});

test("proxy returns only whitelisted authorization metadata", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const router = createIdFinderStaffMetadataProxyRouter({
    privateKeyPem: await exportPKCS8(privateKey),
    internalServiceSecret,
    platformFetch: async (input) => {
      const request = new Request(input);
      const body = await request.json() as Record<string, unknown>;
      return Response.json({
        allowed: false,
        action: "policy.read",
        permission: "idfinder.policy.read",
        requestId: body.requestId,
        reason: "grant_missing",
        rawProviderPayload: { nin: "never-forward-this" },
      });
    },
  });
  await withServer(router, staff, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/metadata`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "policy.read" }) });
    assert.equal(response.status, 200);
    const body = await response.json() as Record<string, unknown>;
    assert.deepEqual(Object.keys(body).sort(), ["action", "allowed", "permission", "reason", "requestId"].sort());
    assert.equal("rawProviderPayload" in body, false);
  });
});

test("proxy rejects an upstream response that does not match its exact action and request", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const router = createIdFinderStaffMetadataProxyRouter({
    privateKeyPem: await exportPKCS8(privateKey),
    internalServiceSecret,
    platformFetch: async () => Response.json({
      allowed: true,
      action: "workflow_metadata.read",
      permission: "idfinder.workflow_metadata.read",
      requestId: "wrong-request",
    }),
  });
  await withServer(router, staff, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/metadata`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "policy.read" }) });
    assert.equal(response.status, 502);
  });
});


test("proxy fails closed when the independent service credential is missing", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  let calls = 0;
  const router = createIdFinderStaffMetadataProxyRouter({
    privateKeyPem: await exportPKCS8(privateKey),
    platformFetch: async () => { calls++; return Response.json({}); },
  });
  await withServer(router, staff, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/metadata`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "policy.read" }) });
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  });
});

test("proxy fails closed when the signing key or private service binding is missing", async () => {
  let calls = 0;
  const router = createIdFinderStaffMetadataProxyRouter({ platformFetch: async () => { calls++; return Response.json({}); } });
  await withServer(router, staff, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/metadata`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "policy.read" }) });
    assert.equal(response.status, 503);
    assert.equal(calls, 0);
  });
});
