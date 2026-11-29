import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSessionCookie,
  createSessionCookie,
  readSessionCookie,
  sessionCookieName,
  createOidcBindingCookie,
  clearOidcBindingCookie,
  readOidcBindingCookie,
} from "./session-cookies.js";

const token = "A".repeat(43);

test("creates a host-only secure HttpOnly SameSite=Lax cookie", () => {
  const cookie = createSessionCookie(token, new Date(Date.now() + 60_000).toISOString());
  assert.ok(cookie.startsWith(`${sessionCookieName}=${token};`));
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.doesNotMatch(cookie, /Domain=/i);
});

test("rejects malformed tokens and expired cookie lifetimes", () => {
  assert.throws(() => createSessionCookie("short", new Date(Date.now() + 60_000).toISOString()), /invalid_session_cookie_token/);
  assert.throws(() => createSessionCookie(token, new Date(Date.now() - 60_000).toISOString()), /invalid_session_cookie_expiry/);
  assert.throws(() => createSessionCookie(token, "not-a-date"), /invalid_session_cookie_expiry/);
});

test("clears the exact session cookie using matching security attributes", () => {
  const cookie = clearSessionCookie();
  assert.ok(cookie.startsWith(`${sessionCookieName}=;`));
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test("reads one valid session cookie and rejects duplicate or malformed values", () => {
  assert.equal(readSessionCookie(`other=x; ${sessionCookieName}=${token}`), token);
  assert.equal(readSessionCookie(`${sessionCookieName}=${token}; ${sessionCookieName}=${token}`), null);
  assert.equal(readSessionCookie(`${sessionCookieName}=bad.token`), null);
  assert.equal(readSessionCookie("other=value"), null);
  assert.equal(readSessionCookie("x".repeat(8_193)), null);
  assert.equal(readSessionCookie(undefined), null);
});


test("creates, reads and clears the short-lived OIDC browser-binding cookie", () => {
  const cookie = createOidcBindingCookie(token);
  assert.match(cookie, /^__Host-arftech_oidc_binding=/);
  assert.match(cookie, /Path=\\//);
  assert.match(cookie, /Max-Age=600/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.doesNotMatch(cookie, /Domain=/i);
  assert.equal(readOidcBindingCookie(`other=x; ${cookie.split(";")[0]}`), token);
  assert.equal(readOidcBindingCookie(`__Host-arftech_oidc_binding=${token}; __Host-arftech_oidc_binding=${token}`), null);
  assert.equal(readOidcBindingCookie("__Host-arftech_oidc_binding=bad.token"), null);
  const cleared = clearOidcBindingCookie();
  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /HttpOnly/);
  assert.match(cleared, /Secure/);
});
