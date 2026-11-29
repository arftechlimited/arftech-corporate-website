import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PostgresWebSessionStore, type SessionSqlClient } from "./postgres-session-store.js";

class FakeDb implements SessionSqlClient {
  calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  rows: unknown[] = [];
  async query<Row = unknown>(sql: string, values: readonly unknown[] = []): Promise<{ rows: Row[] }> {
    this.calls.push({ sql, values });
    return { rows: this.rows as Row[] };
  }
}

const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

test("creates high-entropy opaque session and CSRF tokens while persisting only digests", async () => {
  const db = new FakeDb();
  const store = new PostgresWebSessionStore(db);
  const created = await store.create({
    identityProvider: "arftech-oidc",
    identitySubject: "subject-001",
  });

  assert.equal(created.sessionToken.length, 43);
  assert.equal(created.csrfToken.length, 43);
  assert.notEqual(created.sessionToken, created.csrfToken);
  assert.ok(Date.parse(created.expiresAt) > Date.now());
  assert.match(db.calls[0]!.sql, /INSERT INTO web_sessions/);
  assert.deepEqual(db.calls[0]!.values.slice(0, 4), [
    hash(created.sessionToken), hash(created.csrfToken), "arftech-oidc", "subject-001",
  ]);
  assert.equal(db.calls[0]!.values.includes(created.sessionToken), false);
  assert.equal(db.calls[0]!.values.includes(created.csrfToken), false);
});

test("rejects malformed identity and unsafe session lifetimes", async () => {
  const store = new PostgresWebSessionStore(new FakeDb());
  await assert.rejects(store.create({ identityProvider: " ", identitySubject: "user" }), /invalid_session_identity/);
  await assert.rejects(store.create({ identityProvider: "idp", identitySubject: "user", ttlSeconds: 1 }), /invalid_session_ttl/);
  await assert.rejects(store.create({ identityProvider: "idp", identitySubject: "user", ttlSeconds: 86_401 }), /invalid_session_ttl/);
});

test("resolves active session by digest and updates last-seen metadata", async () => {
  const db = new FakeDb();
  db.rows = [{
    identity_provider: "arftech-oidc",
    identity_subject: "subject-001",
    expires_at: "2026-12-01T00:00:00.000Z",
  }];
  const store = new PostgresWebSessionStore(db);
  const session = await store.resolve("opaque-session-token");

  assert.deepEqual(session, {
    identityProvider: "arftech-oidc",
    identitySubject: "subject-001",
    expiresAt: "2026-12-01T00:00:00.000Z",
  });
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0]!.sql, /UPDATE web_sessions/);
  assert.ok(db.calls[0]!.sql.includes("revoked_at IS NULL AND expires_at > now()"));
  assert.ok(db.calls[0]!.sql.includes("RETURNING identity_provider"));
  assert.deepEqual(db.calls[0]!.values, [hash("opaque-session-token")]);
});

test("returns null for missing sessions and rejects oversized session tokens", async () => {
  const db = new FakeDb();
  const store = new PostgresWebSessionStore(db);
  assert.equal(await store.resolve("unknown"), null);
  assert.equal(await store.resolve("x".repeat(257)), null);
  assert.equal(db.calls.length, 1);
});

test("validates CSRF token against its stored digest using active session lookup", async () => {
  const db = new FakeDb();
  const csrfToken = "csrf-token-from-cookie-or-response";
  db.rows = [{ csrf_token_hash: hash(csrfToken) }];
  const store = new PostgresWebSessionStore(db);
  assert.equal(await store.verifyCsrf("opaque-session", csrfToken), true);
  assert.equal(await store.verifyCsrf("opaque-session", "wrong-token"), false);
  assert.equal(await store.verifyCsrf("x".repeat(257), csrfToken), false);
  assert.match(db.calls[0]!.sql, /revoked_at IS NULL AND expires_at > now()/);
});

test("revokes one session idempotently", async () => {
  const db = new FakeDb();
  db.rows = [{ token_hash: hash("opaque-session") }];
  const store = new PostgresWebSessionStore(db);
  assert.equal(await store.revoke("opaque-session"), true);
  assert.deepEqual(db.calls[0]!.values, [hash("opaque-session"), "user_logout"]);
  assert.match(db.calls[0]!.sql, /revoked_at = now()/);
  db.rows = [];
  assert.equal(await store.revoke("opaque-session"), false);
});

test("revokes every session for an identity without touching another identity", async () => {
  const db = new FakeDb();
  db.rows = [{ token_hash: "a" }, { token_hash: "b" }];
  const store = new PostgresWebSessionStore(db);
  assert.equal(await store.revokeAllForIdentity("arftech-oidc", "subject-001"), 2);
  assert.deepEqual(db.calls[0]!.values, ["arftech-oidc", "subject-001", "administrator_revocation"]);
  assert.match(db.calls[0]!.sql, /identity_provider = \$1 AND identity_subject = \$2/);
});
