import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { createLocalJWKSet, jwtVerify } from "jose";
import { createInventoryAssertionBridge } from "./inventory-assertion-bridge.js";
import { createSessionAuthenticationMiddleware } from "./session-authentication.js";
import type { AuthenticatedPrincipal } from "./principal.js";

const issuer = "https://command.arftech.com.ng/identity/inventory";
const audience = "arftech-inventory-api";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const config = {
  issuer, audience, keyId: "command-centre-test-2026",
  privateKeyPem, apiBaseUrl: "https://platform-api.example.com",
};
const admin: AuthenticatedPrincipal = {
  subject: "trusted-staff-123", roles: ["super_admin"],
  divisionIds: [], projectIds: [], organisationId: "arftech-org",
};
let principal: AuthenticatedPrincipal = admin;
let captured: { url: string; init: RequestInit } | undefined;

async function withServer(run: (base: string) => Promise<void>) {
  const bridge = createInventoryAssertionBridge(config, async (input, init) => {
    captured = { url: String(input), init: init ?? {} };
    return new Response(JSON.stringify({ status: "inventory_adjusted" }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  });
  const app = express();
  app.use(express.json());
  app.use(bridge.jwksRouter);
  app.use("/api", createSessionAuthenticationMiddleware({
    store: {
      resolve: async () => ({ identityProvider: "arftech-oidc", identitySubject: principal.subject, expiresAt: new Date(Date.now() + 60_000).toISOString() }),
      verifyCsrf: async (_sessionToken: string, csrfToken: string) => csrfToken === "valid-csrf-token",
    } as never,
    principalResolver: { resolve: async () => principal },
  }));
  app.use("/api", bridge.apiRouter);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally {
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve()));
  }
}

test("publishes only the public RSA signing key", async () => {
  await withServer(async base => {
    const response = await fetch(base + "/.well-known/arftech-inventory-jwks.json");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=300");
    const body = await response.json() as { keys: Array<Record<string, unknown>> };
    assert.equal(body.keys.length, 1);
    const signingKey = body.keys[0];
    assert.ok(signingKey);
    assert.equal(signingKey.kid, config.keyId);
    assert.equal(signingKey.alg, "RS256");
    assert.equal(signingKey.use, "sig");
    assert.equal("d" in signingKey, false);
    assert.equal("p" in signingKey, false);
  });
});

test("signs a short-lived assertion and proxies only allow-listed stock fields", async () => {
  captured = undefined;
  await withServer(async base => {
    const response = await fetch(base + "/api/internal/inventory/adjustments", {
      method: "POST", headers: { "content-type": "application/json", cookie: `__Host-arftech_session=${"A".repeat(43)}`, "x-csrf-token": "valid-csrf-token" },
      body: JSON.stringify({
        product_id: "b2a2d9e0-1c1e-4d6f-a6aa-7b5fbe2e41c2",
        quantity_delta: 8, reference: "restock-2026-001",
        reason: "Verified supplier delivery", actor_id: "forged-browser-actor",
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(captured?.url, "https://platform-api.example.com/internal/inventory/adjustments");
    const headers = captured?.init.headers as Record<string, string>;
    const authorization = headers.authorization;
    assert.ok(authorization);
    const token = authorization.replace(/^Bearer /u, "");
    const jwksResponse = await fetch(base + "/.well-known/arftech-inventory-jwks.json");
    const jwks = await jwksResponse.json() as { keys: Parameters<typeof createLocalJWKSet>[0]["keys"] };
    const { payload, protectedHeader } = await jwtVerify(token, createLocalJWKSet(jwks), {
      issuer, audience, algorithms: ["RS256"],
      requiredClaims: ["sub", "iss", "aud", "exp", "iat", "jti"],
    });
    assert.equal(protectedHeader.kid, config.keyId);
    assert.equal(payload.sub, admin.subject);
    assert.deepEqual(payload.roles, ["super_admin"]);
    assert.equal(payload.organisation_id, admin.organisationId);
    assert.equal(typeof payload.jti, "string");
    assert.ok(Number(payload.exp) - Number(payload.iat) <= 60);
    const sent = JSON.parse(String(captured?.init.body)) as Record<string, unknown>;
    assert.equal(sent.quantity_delta, 8);
    assert.equal(sent.reason, "Verified supplier delivery");
    assert.equal("actor_id" in sent, false);
  });
});

test("requires a browser session cookie, denies non-super-admin and rejects malformed product IDs", async () => {
  captured = undefined;
  await withServer(async base => {
    let noSession = await fetch(base + "/api/internal/inventory/reconciliation");
    assert.equal(noSession.status, 401);
    const noCsrf = await fetch(base + "/api/internal/inventory/adjustments", {
      method: "POST", headers: { cookie: `__Host-arftech_session=${"A".repeat(43)}`, "content-type": "application/json" }, body: JSON.stringify({}),
    });
    assert.equal(noCsrf.status, 403);
    principal = { ...admin, roles: ["staff"] } as AuthenticatedPrincipal;
    let response = await fetch(base + "/api/internal/inventory/reconciliation", { headers: { cookie: `__Host-arftech_session=${"A".repeat(43)}` } });
    assert.equal(response.status, 403);
    principal = admin;
    response = await fetch(base + "/api/internal/inventory/not-a-uuid/movements", { headers: { cookie: `__Host-arftech_session=${"A".repeat(43)}` } });
    assert.equal(response.status, 400);
    assert.equal(captured, undefined);
  });
});

test("fails closed for weak keys and non-HTTPS endpoints", () => {
  const weak = generateKeyPairSync("rsa", { modulusLength: 1024 }).privateKey
    .export({ type: "pkcs8", format: "pem" }).toString();
  assert.throws(() => createInventoryAssertionBridge({ ...config, privateKeyPem: weak }), /rsa_2048_or_stronger/);
  assert.throws(() => createInventoryAssertionBridge({ ...config, issuer: "http://command.example" }), /must_be_https/);
  assert.throws(() => createInventoryAssertionBridge({ ...config, apiBaseUrl: "http://platform.example" }), /must_be_https/);
});
