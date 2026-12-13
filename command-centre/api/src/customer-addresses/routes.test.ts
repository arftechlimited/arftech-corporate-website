import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createCustomerShippingAddressesRouter } from "./routes.js";

const payload = {
  records: [{
    id: "guest_opaque",
    sourceType: "guest",
    recipientName: "Ada Customer",
    email: "ada@example.com",
    phone: "+2348012345678",
    street: "12 Market Road",
    city: "Jos",
    state: "Plateau",
    lga: "Jos North",
    postcode: "930001",
    deliveryNote: "",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    expiresAt: "2027-05-31T00:00:00.000Z",
  }],
  nextCursor: null,
  checkedAt: "2026-12-13T10:00:00.000Z",
};

async function withServer(options: {
  roles?: string[];
  routerOptions?: Parameters<typeof createCustomerShippingAddressesRouter>[0];
} = {}) {
  const app = express();
  app.use((req, _res, next) => {
    req.principal = {
      subject: "admin-subject",
      roles: (options.roles || ["super_admin"]) as any,
      divisionIds: [],
      projectIds: [],
      organisationId: "00000000-0000-4000-8000-000000000001",
    };
    next();
  });
  app.use("/api/admin/customer-shipping-addresses", createCustomerShippingAddressesRouter(
    options.routerOptions || {
      platformApiBaseUrl: "https://api.arftech.com.ng",
      serviceSecret: "x".repeat(40),
      auditSink: async () => undefined,
      fetcher: async () => new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } }),
    },
  ));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not bind");
  return {
    url: "http://127.0.0.1:" + address.port + "/api/admin/customer-shipping-addresses",
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

test("super admin receives current read-only address data and access is audited", async () => {
  let requestUrl = "";
  let requestSecret = "";
  let audit: unknown;
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://api.arftech.com.ng",
      serviceSecret: "x".repeat(40),
      auditSink: async (event) => { audit = event; },
      fetcher: async (input, init) => {
        requestUrl = String(input);
        requestSecret = new Headers(init?.headers).get("x-arftech-customer-addresses-secret") || "";
        return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
      },
    },
  });
  try {
    const response = await fetch(server.url + "?q=Ada&limit=25");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(body.records[0].email, "ada@example.com");
    assert.match(requestUrl, /q=Ada/);
    assert.equal(requestSecret, "x".repeat(40));
    assert.equal((audit as any).action, "READ_CUSTOMER_SHIPPING_ADDRESSES");
    assert.equal((audit as any).metadata.resultCount, 1);
    assert.equal(JSON.stringify(audit).includes("Ada Customer"), false);
  } finally {
    await server.close();
  }
});

test("non-super-admin roles are denied before contacting the platform", async () => {
  let called = false;
  const server = await withServer({
    roles: ["executive"],
    routerOptions: {
      platformApiBaseUrl: "https://api.arftech.com.ng",
      serviceSecret: "x".repeat(40),
      auditSink: async () => undefined,
      fetcher: async () => { called = true; return new Response("{}", { status: 200 }); },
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

test("invalid pagination parameters are rejected before contacting the platform", async () => {
  let called = false;
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://api.arftech.com.ng",
      serviceSecret: "x".repeat(40),
      auditSink: async () => undefined,
      fetcher: async () => { called = true; return new Response("{}", { status: 200 }); },
    },
  });
  try {
    const response = await fetch(server.url + "?limit=1000");
    assert.equal(response.status, 400);
    assert.equal(called, false);
  } finally {
    await server.close();
  }
});

test("fails closed when durable audit logging is not configured", async () => {
  let called = false;
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://api.arftech.com.ng",
      serviceSecret: "x".repeat(40),
      fetcher: async () => { called = true; return new Response(JSON.stringify(payload), { status: 200 }); },
    },
  });
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 503);
    assert.equal(called, false);
  } finally {
    await server.close();
  }
});

test("fails closed when the private Platform API service binding is unavailable", async () => {
  const server = await withServer({
    routerOptions: {
      platformApiBaseUrl: "https://platform.internal",
      serviceSecret: "x".repeat(40),
      auditSink: async () => undefined,
    },
  });
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "customer_shipping_addresses_not_configured" });
  } finally {
    await server.close();
  }
});
