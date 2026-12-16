import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createArewaReadinessRouter } from "./routes.js";

const payload = {
  provider: "arewa",
  checked_at: "2026-12-16T20:00:00.000Z",
  checks: {
    authentication_and_wallet_access: { available: true, error_code: null },
    airtime_price_catalogue: { available: true, error_code: null },
    data_catalogues: {
      "mtn-data": { available: true, error_code: null },
      "airtel-data": { available: false, error_code: "catalogue_unavailable" },
      "glo-data": { available: true, error_code: null },
      "etisalat-data": { available: true, error_code: null },
    },
  },
  services: { airtime: { available: true }, data: { available: false } },
  purchase_requests_sent: 0,
  customer_wallets_accessed: false,
};

async function withServer(options: {
  roles?: string[];
  routerOptions?: Parameters<typeof createArewaReadinessRouter>[0];
} = {}) {
  const app = express();
  app.use((req, _res, next) => {
    req.principal = {
      subject: "super-admin-subject",
      roles: (options.roles || ["super_admin"]) as any,
      divisionIds: [],
      projectIds: [],
      organisationId: "00000000-0000-4000-8000-000000000001",
    };
    next();
  });
  app.use("/api/admin", createArewaReadinessRouter(options.routerOptions || {
    platformApiBaseUrl: "https://platform.internal",
    serviceSecret: "x".repeat(40),
    auditSink: async () => undefined,
    fetcher: async () => new Response(JSON.stringify(payload), { status: 503 }),
  }));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not bind");
  return {
    url: "http://127.0.0.1:" + address.port + "/api/admin/arewa-readiness",
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

test("super admin receives safe readiness diagnostics even when provider readiness is not ready", async () => {
  let requestUrl = "";
  let requestSecret = "";
  let audit: any;
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://platform.internal",
      serviceSecret: "x".repeat(40),
      auditSink: async (event) => { audit = event; },
      fetcher: async (input, init) => {
        requestUrl = String(input);
        requestSecret = new Headers(init?.headers).get("x-arftech-arewa-readiness-secret") || "";
        return new Response(JSON.stringify(payload), { status: 503 });
      },
    },
  });
  try {
    const response = await fetch(server.url);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(requestUrl, /api\/internal\/admin\/arewa\/readiness$/);
    assert.equal(requestSecret, "x".repeat(40));
    assert.equal(body.services.airtime.available, true);
    assert.equal(body.services.data.available, false);
    assert.equal(body.checks.data_catalogues["airtel-data"].error_code, "catalogue_unavailable");
    assert.equal(body.purchaseRequestsSent, 0);
    assert.equal(body.customerWalletsAccessed, false);
    assert.equal(audit.action, "READ_AREWA_PROVIDER_READINESS");
    assert.equal(JSON.stringify(audit).includes("x".repeat(40)), false);
  } finally {
    await server.close();
  }
});

test("non-super-admin roles are denied before contacting the provider", async () => {
  let called = false;
  const server = await withServer({
    roles: ["executive"],
    routerOptions: {
      platformApiBaseUrl: "https://platform.internal",
      serviceSecret: "x".repeat(40),
      auditSink: async () => undefined,
      fetcher: async () => { called = true; return new Response(JSON.stringify(payload)); },
    },
  });
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 403);
    assert.equal(called, false);
  } finally {
    await server.close();
  }
});

test("fails closed when the shared secret, service binding or audit sink is missing", async () => {
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://platform.internal",
      serviceSecret: "short",
      auditSink: async () => undefined,
    },
  });
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "arewa_readiness_not_configured" });
  } finally {
    await server.close();
  }
});

test("rejects malformed upstream diagnostics without returning their body", async () => {
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://platform.internal",
      serviceSecret: "x".repeat(40),
      auditSink: async () => undefined,
      fetcher: async () => new Response(JSON.stringify({ raw_provider_body: "sensitive" }), { status: 200 }),
    },
  });
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "arewa_readiness_response_invalid" });
  } finally {
    await server.close();
  }
});
