import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response, NextFunction } from "express";
import { createSessionAuthenticationMiddleware } from "./session-authentication.js";
import type { AuthenticatedPrincipal } from "./principal.js";

const token = "A".repeat(43);
const csrf = "B".repeat(43);
const principal: AuthenticatedPrincipal = {
  subject: "subject-1",
  roles: ["staff"],
  divisionIds: ["software-engineering-digital-platforms"],
  projectIds: [],
  organisationId: "arftech",
};
const session = {
  identityProvider: "arftech-oidc",
  identitySubject: "subject-1",
  expiresAt: "2026-12-01T00:00:00.000Z",
};

function harness(options: {
  cookie?: string;
  authorization?: string;
  method?: string;
  csrfHeader?: string;
  resolveSession?: () => Promise<typeof session | null>;
  verifyCsrf?: () => Promise<boolean>;
  resolvePrincipal?: () => Promise<AuthenticatedPrincipal | null>;
}) {
  let statusCode = 200;
  let payload: unknown;
  let nextCalled = false;
  const req = {
    method: options.method ?? "GET",
    headers: {
      cookie: options.cookie,
      authorization: options.authorization,
    },
    header(name: string) {
      return name.toLowerCase() === "x-csrf-token" ? options.csrfHeader : undefined;
    },
  } as unknown as Request;
  const res = {
    status(code: number) { statusCode = code; return this; },
    json(value: unknown) { payload = value; return this; },
  } as unknown as Response;
  const next = (() => { nextCalled = true; }) as NextFunction;
  const middleware = createSessionAuthenticationMiddleware({
    store: {
      resolve: options.resolveSession ?? (async () => session),
      verifyCsrf: options.verifyCsrf ?? (async () => true),
    } as never,
    principalResolver: {
      resolve: options.resolvePrincipal ?? (async () => principal),
    },
  });
  return {
    run: () => middleware(req, res, next),
    result: () => ({ statusCode, payload, nextCalled, principal: req.principal }),
  };
}

test("continues to bearer authentication when no session cookie is present", async () => {
  const h = harness({});
  await h.run();
  assert.equal(h.result().nextCalled, true);
  assert.equal(h.result().principal, undefined);
});

test("authenticates an active cookie session and resolves trusted principal", async () => {
  const h = harness({ cookie: `__Host-arftech_session=${token}` });
  await h.run();
  assert.equal(h.result().nextCalled, true);
  assert.deepEqual(h.result().principal, principal);
});

test("rejects ambiguous cookie and bearer credentials", async () => {
  const h = harness({
    cookie: `__Host-arftech_session=${token}`,
    authorization: "Bearer access-token",
  });
  await h.run();
  assert.deepEqual(h.result(), {
    statusCode: 400,
    payload: { error: "ambiguous_authentication_credentials" },
    nextCalled: false,
    principal: undefined,
  });
});

test("rejects expired or revoked sessions", async () => {
  const h = harness({ cookie: `__Host-arftech_session=${token}`, resolveSession: async () => null });
  await h.run();
  assert.equal(h.result().statusCode, 401);
  assert.deepEqual(h.result().payload, { error: "invalid_or_expired_session" });
});

test("requires session-bound CSRF token for unsafe methods", async () => {
  const missing = harness({ cookie: `__Host-arftech_session=${token}`, method: "POST", csrfHeader: undefined });
  await missing.run();
  assert.equal(missing.result().statusCode, 403);

  const invalid = harness({
    cookie: `__Host-arftech_session=${token}`,
    method: "PATCH",
    csrfHeader: csrf,
    verifyCsrf: async () => false,
  });
  await invalid.run();
  assert.equal(invalid.result().statusCode, 403);
  assert.deepEqual(invalid.result().payload, { error: "csrf_validation_failed" });
});

test("does not require CSRF token for safe read methods", async () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    const h = harness({
      cookie: `__Host-arftech_session=${token}`,
      method,
      verifyCsrf: async () => { throw new Error("must not be called"); },
    });
    await h.run();
    assert.equal(h.result().nextCalled, true, method);
  }
});

test("fails closed when trusted identity mapping is unavailable or mismatched", async () => {
  const missing = harness({
    cookie: `__Host-arftech_session=${token}`,
    resolvePrincipal: async () => null,
  });
  await missing.run();
  assert.equal(missing.result().statusCode, 401);

  const mismatch = harness({
    cookie: `__Host-arftech_session=${token}`,
    resolvePrincipal: async () => ({ ...principal, subject: "other-subject" }),
  });
  await mismatch.run();
  assert.equal(mismatch.result().statusCode, 401);
});

test("hides session store failures behind a service error", async () => {
  const h = harness({
    cookie: `__Host-arftech_session=${token}`,
    resolveSession: async () => { throw new Error("database internals"); },
  });
  await h.run();
  assert.equal(h.result().statusCode, 503);
  assert.deepEqual(h.result().payload, { error: "session_authentication_temporarily_unavailable" });
});
