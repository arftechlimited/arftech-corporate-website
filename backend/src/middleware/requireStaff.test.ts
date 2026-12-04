import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, Response } from "express";
import { requireRole, type StaffRole } from "./requireStaff";

function invoke(role: StaffRole | undefined, allowed: StaffRole[]) {
  let statusCode = 200;
  let payload: unknown;
  let nextCalled = false;
  const request = { staff: role ? { id: "test-staff-id", email: "test@example.invalid", role } : undefined } as Request;
  const response = {
    status(code: number) { statusCode = code; return this; },
    json(body: unknown) { payload = body; return this; },
  } as unknown as Response;
  const next: NextFunction = () => { nextCalled = true; };
  requireRole(...allowed)(request, response, next);
  return { statusCode, payload, nextCalled };
}

test("viewer is allowed to read when viewer is an allowed role", () => {
  const result = invoke("viewer", ["admin", "staff", "viewer"]);
  assert.equal(result.nextCalled, true);
  assert.equal(result.statusCode, 200);
});

test("viewer cannot perform staff mutations", () => {
  const result = invoke("viewer", ["admin", "staff"]);
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.payload, {
    success: false,
    error: { code: "INSUFFICIENT_ROLE", message: "You do not have permission for this action." },
  });
});

test("staff can perform operational mutations but is not an admin", () => {
  assert.equal(invoke("staff", ["admin", "staff"]).nextCalled, true);
  assert.equal(invoke("staff", ["admin"]).statusCode, 403);
});

test("admin can perform admin-only actions", () => {
  assert.equal(invoke("admin", ["admin"]).nextCalled, true);
});

test("missing staff identity is denied", () => {
  const result = invoke(undefined, ["admin", "staff", "viewer"]);
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
});
