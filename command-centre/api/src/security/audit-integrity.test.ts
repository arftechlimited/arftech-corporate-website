import test from "node:test";
import assert from "node:assert/strict";
import { auditRequest, type AuditEvent } from "./audit.js";
import type { Request, Response, NextFunction } from "express";

async function captureAudit(statusCode: number, route?: string, userAgent?: string) {
  let captured: AuditEvent | undefined;
  let finish: (() => void) | undefined;
  const req = {
    method: "PATCH",
    route: route ? { path: route } : undefined,
    ip: "127.0.0.1",
    principal: undefined,
    get: (name: string) => name === "user-agent" ? userAgent : undefined,
  } as unknown as Request;
  const res = {
    statusCode,
    setHeader: () => undefined,
    once: (_event: string, callback: () => void) => { finish = callback; },
  } as unknown as Response;

  auditRequest(async (event) => { captured = event; })(
    req, res, (() => undefined) as NextFunction,
  );
  finish?.();
  await new Promise((resolve) => setImmediate(resolve));
  return captured;
}

test("audit classifies authorization denials separately from server failures", async () => {
  assert.equal((await captureAudit(403, "/api/finance/:id"))?.outcome, "denied");
  assert.equal((await captureAudit(500, "/api/finance/:id"))?.outcome, "failure");
  assert.equal((await captureAudit(200, "/api/finance/:id"))?.outcome, "success");
});

test("audit uses a safe fallback for unmatched routes and bounds user-agent metadata", async () => {
  const event = await captureAudit(404, undefined, "x".repeat(400));
  assert.equal(event?.resourceType, "unmatched_route");
  assert.equal(event?.userAgent?.length, 256);
  assert.equal(event?.actorSubject, null);
});

test("audit sink rejection does not cause an unhandled request-path failure", async () => {
  let finish: (() => void) | undefined;
  const req = { method: "GET", route: { path: "/api/health" }, get: () => undefined } as unknown as Request;
  const res = {
    statusCode: 200,
    setHeader: () => undefined,
    once: (_event: string, callback: () => void) => { finish = callback; },
  } as unknown as Response;
  auditRequest(async () => { throw new Error("storage unavailable"); })(
    req, res, (() => undefined) as NextFunction,
  );
  finish?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(true);
});
