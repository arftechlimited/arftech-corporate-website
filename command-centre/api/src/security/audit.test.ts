import test from "node:test";
import assert from "node:assert/strict";
import { auditRequest, type AuditEvent } from "./audit.js";
import type { Request, Response, NextFunction } from "express";

test("audit middleware assigns a request ID and records metadata without payloads", async () => {
  let captured: AuditEvent | undefined;
  let finish: (() => void) | undefined;
  const headers = new Map<string, string>();
  const req = {
    method: "POST",
    route: { path: "/api/projects/:projectId" },
    ip: "127.0.0.1",
    principal: { subject: "user-123", roles: ["staff"], divisionIds: [], projectIds: [] },
    get: (name: string) => name === "user-agent" ? "test-agent" : undefined,
  } as unknown as Request;
  const res = {
    statusCode: 201,
    setHeader: (name: string, value: string) => headers.set(name, value),
    once: (_event: string, callback: () => void) => { finish = callback; },
  } as unknown as Response;
  let nextCalled = false;
  const middleware = auditRequest(async (event) => { captured = event; });
  middleware(req, res, (() => { nextCalled = true; }) as NextFunction);
  assert.equal(nextCalled, true);
  assert.ok(headers.get("x-request-id"));
  finish?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(captured?.actorSubject, "user-123");
  assert.equal(captured?.resourceType, "/api/projects/:projectId");
  assert.equal(captured?.outcome, "success");
  assert.equal(captured?.userAgent, "test-agent");
  assert.equal("body" in (captured ?? {}), false);
  assert.equal("authorization" in (captured ?? {}), false);
});

test("audit middleware does not require a configured sink", () => {
  const req = { method: "GET" } as Request;
  const res = {
    setHeader: () => undefined,
    once: () => undefined,
  } as unknown as Response;
  let called = false;
  auditRequest()(req, res, (() => { called = true; }) as NextFunction);
  assert.equal(called, true);
});


test("audit sink persistence failures reach the alert hook without escaping the response path", async () => {
  let finish: (() => void) | undefined;
  let alerted = false;
  const req = {
    method: "POST",
    route: { path: "/api/finance/requisitions" },
    get: () => undefined,
  } as unknown as Request;
  const res = {
    statusCode: 201,
    setHeader: () => undefined,
    once: (_event: string, callback: () => void) => { finish = callback; },
  } as unknown as Response;
  let nextCalled = false;
  const middleware = auditRequest(
    async () => { throw new Error("database unavailable"); },
    (error, event) => {
      alerted = error instanceof Error && error.message === "database unavailable" &&
        event.resourceType === "/api/finance/requisitions";
      throw new Error("alert transport unavailable");
    },
  );
  middleware(req, res, (() => { nextCalled = true; }) as NextFunction);
  assert.equal(nextCalled, true);
  finish?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(alerted, true);
});
