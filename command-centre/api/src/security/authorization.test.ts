import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response, NextFunction } from "express";
import { requireAuthenticated, requireAnyRole, requireDivisionScope } from "./authorization.js";
import type { AuthenticatedPrincipal } from "./principal.js";

function harness(principal?: AuthenticatedPrincipal, params: Record<string, string> = {}) {
  let statusCode = 200;
  let payload: unknown;
  let nextCalled = false;
  const req = { principal, params } as unknown as Request;
  const res = {
    status(code: number) { statusCode = code; return this; },
    json(value: unknown) { payload = value; return this; },
  } as unknown as Response;
  const next = (() => { nextCalled = true; }) as NextFunction;
  return { req, res, next, result: () => ({ statusCode, payload, nextCalled }) };
}

const divisionLead: AuthenticatedPrincipal = {
  subject: "division-lead",
  roles: ["division_lead"],
  divisionIds: ["software-engineering-digital-platforms"],
  projectIds: [],
  organisationId: "org-a",
};

test("authentication middleware rejects anonymous requests", () => {
  const h = harness();
  requireAuthenticated(h.req, h.res, h.next);
  assert.deepEqual(h.result(), {
    statusCode: 401,
    payload: { error: "authentication_required" },
    nextCalled: false,
  });
});

test("role middleware rejects anonymous and disallowed roles", () => {
  const anonymous = harness();
  requireAnyRole("finance")(anonymous.req, anonymous.res, anonymous.next);
  assert.equal(anonymous.result().statusCode, 401);

  const staff = harness({ ...divisionLead, roles: ["staff"] });
  requireAnyRole("finance", "super_admin")(staff.req, staff.res, staff.next);
  assert.deepEqual(staff.result(), {
    statusCode: 403,
    payload: { error: "insufficient_permission" },
    nextCalled: false,
  });
});

test("role middleware permits an explicitly allowed role", () => {
  const finance = harness({ ...divisionLead, roles: ["finance"] });
  requireAnyRole("finance")(finance.req, finance.res, finance.next);
  assert.equal(finance.result().nextCalled, true);
});

test("division scope denies missing and out-of-scope divisions", () => {
  for (const divisionId of ["", "artificial-intelligence-automation"]) {
    const h = harness(divisionLead, divisionId ? { divisionId } : {});
    requireDivisionScope()(h.req, h.res, h.next);
    assert.equal(h.result().statusCode, 403);
    assert.equal(h.result().payload && (h.result().payload as { error: string }).error, "division_scope_denied");
  }
});

test("division scope permits assigned division and global executive access", () => {
  const assigned = harness(divisionLead, { divisionId: "software-engineering-digital-platforms" });
  requireDivisionScope()(assigned.req, assigned.res, assigned.next);
  assert.equal(assigned.result().nextCalled, true);

  const executive = harness({ ...divisionLead, roles: ["executive"], divisionIds: [] }, { divisionId: "any-division" });
  requireDivisionScope()(executive.req, executive.res, executive.next);
  assert.equal(executive.result().nextCalled, true);
});
