import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { createCustomerPolicyAdministrationRouter } from "./routes.js";

test("customer policy administration enforces roles and audits trusted actor and reason", async () => {
  const auditEvents: Array<Record<string, unknown>> = [];
  const upstreamBodies: Array<Record<string, unknown>> = [];
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.header("x-test-role");
    if (role) {
      req.principal = {
        subject: `session:${role}`,
        roles: [role as "super_admin" | "executive" | "staff"],
        divisionIds: [],
        projectIds: [],
        organisationId: "00000000-0000-4000-8000-000000000001",
      };
    }
    next();
  });
  app.use("/policies", createCustomerPolicyAdministrationRouter({
    platformApiBaseUrl: "https://platform.internal",
    serviceSecret: "test-secret-with-at-least-thirty-two-characters",
    fetcher: async (_input, init) => {
      if (init?.method === "POST") {
        upstreamBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      }
      return new Response(JSON.stringify({ versions: [], accepted: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    auditSink: async (event) => { auditEvents.push(event as unknown as Record<string, unknown>); },
  }));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const anonymousRead = await fetch(`${baseUrl}/policies`);
    const anonymousWrite = await fetch(`${baseUrl}/policies`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    });
    assert.equal(anonymousRead.status, 401);
    assert.equal(anonymousWrite.status, 401);

    const staffRead = await fetch(`${baseUrl}/policies`, { headers: { "x-test-role": "staff" } });
    const staffWrite = await fetch(`${baseUrl}/policies`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-test-role": "staff" }, body: "{}",
    });
    assert.equal(staffRead.status, 403);
    assert.equal(staffWrite.status, 403);

    const executiveWrite = await fetch(`${baseUrl}/policies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-role": "executive" },
      body: JSON.stringify({
        action: "CREATE_DRAFT",
        policyKey: "TERMS_OF_SERVICE",
        version: "1.0",
        title: "Terms of Service",
        content: "Draft policy content.",
        reason: "Initial policy publication preparation",
        actor: "browser-forged-actor",
      }),
    });
    assert.equal(executiveWrite.status, 200);
    assert.equal(upstreamBodies[0]?.actor, "session:executive");
    assert.equal(upstreamBodies[0]?.reason, "Initial policy publication preparation");

    const superAdminRead = await fetch(`${baseUrl}/policies`, {
      headers: { "x-test-role": "super_admin" },
    });
    assert.equal(superAdminRead.status, 200);

    const writeAudit = auditEvents.find((event) => event.action === "CUSTOMER_POLICY_CREATE_DRAFT");
    assert.equal(writeAudit?.actorSubject, "session:executive");
    assert.equal((writeAudit?.metadata as Record<string, unknown>)?.reason, "Initial policy publication preparation");
    assert.equal(writeAudit?.outcome, "success");
    assert.ok(auditEvents.some((event) => event.action === "READ_CUSTOMER_POLICIES"));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
