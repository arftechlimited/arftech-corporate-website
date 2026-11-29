import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import pg from "pg";
import { PostgresWebSessionStore } from "../dist/security/postgres-session-store.js";
import { PostgresUserAdministrationRepository } from "../dist/admin/user-administration.js";
import { PostgresDatabase } from "../dist/database/postgres-database.js";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const database = new PostgresDatabase({ connectionString: process.env.DATABASE_URL, maxConnections: 2 });
const identityProvider = "integration-test-oidc";
const identitySubject = `session-test-${randomUUID()}`;
const userId = randomUUID();
const adminUserId = randomUUID();
const organisationId = randomUUID();
const hash = (value) => createHash("sha256").update(value, "utf8").digest("hex");

try {
  await pool.query(
    `INSERT INTO platform_users (id, identity_provider, identity_subject, display_name, email)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, identityProvider, identitySubject, "Session Integration Test", `${identitySubject}@example.invalid`],
  );

  await pool.query("INSERT INTO organisations (id,legal_name,slug) VALUES ($1::uuid,'Session Test Tenant',$2)",[organisationId,"session-"+organisationId]);
  await pool.query("INSERT INTO platform_users (id,identity_provider,identity_subject,display_name,email) VALUES ($1,$2,'session-admin','Session Admin','session-admin@example.invalid')",[adminUserId,identityProvider]);
  await pool.query("INSERT INTO organisation_memberships (organisation_id,user_id,membership_status,joined_at) VALUES ($1,$2,'active',now()),($1,$3,'active',now())",[organisationId,userId,adminUserId]);
  const store = new PostgresWebSessionStore(pool);
  const first = await store.create({ identityProvider, identitySubject });
  const stored = await pool.query(
    "SELECT token_hash, csrf_token_hash FROM web_sessions WHERE token_hash = $1",
    [hash(first.sessionToken)],
  );
  assert.equal(stored.rowCount, 1);
  assert.equal(stored.rows[0].token_hash, hash(first.sessionToken));
  assert.equal(stored.rows[0].csrf_token_hash, hash(first.csrfToken));
  assert.notEqual(stored.rows[0].token_hash, first.sessionToken);

  const resolved = await store.resolve(first.sessionToken);
  assert.deepEqual(resolved && {
    identityProvider: resolved.identityProvider,
    identitySubject: resolved.identitySubject,
  }, { identityProvider, identitySubject });
  assert.equal(await store.verifyCsrf(first.sessionToken, first.csrfToken), true);
  assert.equal(await store.verifyCsrf(first.sessionToken, "incorrect-csrf-token"), false);

  assert.equal(await store.revoke(first.sessionToken), true);
  assert.equal(await store.resolve(first.sessionToken), null);
  assert.equal(await store.verifyCsrf(first.sessionToken, first.csrfToken), false);
  assert.equal(await store.revoke(first.sessionToken), false);

  const adminRepo = new PostgresUserAdministrationRepository(database, identityProvider);
  const adminSession = await store.create({ identityProvider, identitySubject });
  const listed = await adminRepo.listSessions(organisationId,userId);
  assert.equal(listed.length,2,"administration lists historical and active sessions");
  assert.ok(listed.every(session=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session.session_id)));
  assert.ok(listed.every(session=>!("token_hash" in session)),"administrative session listings never expose credential digests");
  const activeAdminSession=listed.find(session=>session.revoked_at===null);
  assert.ok(activeAdminSession);
  assert.equal(await adminRepo.revokeSession(organisationId,"session-admin",userId,activeAdminSession.session_id,identityProvider),true);
  assert.equal(await store.resolve(adminSession.sessionToken),null,"administrative revocation invalidates the underlying browser token");
  assert.equal(await adminRepo.revokeSession(organisationId,"session-admin",userId,activeAdminSession.session_id,identityProvider),false,"session revocation is idempotent");

  const second = await store.create({ identityProvider, identitySubject });
  const third = await store.create({ identityProvider, identitySubject });
  assert.equal(await store.revokeAllForIdentity(identityProvider, identitySubject), 2);
  assert.equal(await store.resolve(second.sessionToken), null);
  assert.equal(await store.resolve(third.sessionToken), null);

  process.stdout.write("PostgreSQL session integration checks passed: hashed token storage, active lookup, CSRF, administrative session listing without token digests, single-session and identity-wide revocation.\\n");
} finally {
  await pool.query("DELETE FROM organisation_memberships WHERE organisation_id = $1::uuid", [organisationId]).catch(() => undefined);
  await pool.query("DELETE FROM organisations WHERE id = $1::uuid", [organisationId]).catch(() => undefined);
  await pool.query("DELETE FROM platform_users WHERE id = $1", [adminUserId]).catch(() => undefined);
  await pool.query("DELETE FROM platform_users WHERE id = $1", [userId]).catch(() => undefined);
  await database.close();
  await pool.end();
}
