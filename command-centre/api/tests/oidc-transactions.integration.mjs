import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import pg from "pg";
import { createOidcLoginTransaction } from "../dist/security/oidc-login-transaction.js";
import { PostgresOidcTransactionStore } from "../dist/security/postgres-oidc-transaction-store.js";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const key = randomBytes(32).toString("hex");
const hash = (value) => createHash("sha256").update(value, "utf8").digest("hex");

try {
  const store = new PostgresOidcTransactionStore(pool, key);
  const transaction = createOidcLoginTransaction();
  const browserBinding = randomBytes(32).toString("base64url");
  await store.create(transaction, browserBinding);

  const stored = await pool.query(
    "SELECT state_hash, nonce, code_verifier_ciphertext FROM oidc_login_transactions WHERE state_hash = $1",
    [hash(transaction.state)],
  );
  assert.equal(stored.rowCount, 1);
  assert.equal(stored.rows[0].state_hash, hash(transaction.state));
  assert.notEqual(stored.rows[0].state_hash, transaction.state);
  assert.notEqual(stored.rows[0].code_verifier_ciphertext, transaction.codeVerifier);

  assert.equal(await store.consume(transaction.state, randomBytes(32).toString("base64url")), null);
  const consumed = await store.consume(transaction.state, browserBinding);
  assert.equal(consumed?.nonce, transaction.nonce);
  assert.equal(consumed?.codeVerifier, transaction.codeVerifier);
  assert.equal(await store.consume(transaction.state, browserBinding), null);

  const expired = createOidcLoginTransaction(Date.now() - 11 * 60 * 1000);
  const expiredBinding = randomBytes(32).toString("base64url");
  await store.create(expired, expiredBinding);
  assert.equal(await store.consume(expired.state, expiredBinding), null);
  await store.purgeExpired();

  const invitationTransaction = { ...createOidcLoginTransaction(), invitationTokenHash: "a".repeat(64) };
  const invitationBinding = randomBytes(32).toString("base64url");
  await store.create(invitationTransaction, invitationBinding);
  const invitationStored = await pool.query(
    "SELECT invitation_token_hash FROM oidc_login_transactions WHERE state_hash=$1",
    [hash(invitationTransaction.state)],
  );
  assert.equal(invitationStored.rows[0].invitation_token_hash, "a".repeat(64));
  const invitationConsumed = await store.consume(invitationTransaction.state, invitationBinding);
  assert.equal(invitationConsumed?.invitationTokenHash, "a".repeat(64));

  process.stdout.write("OIDC transaction integration checks passed: hashed state, encrypted PKCE verifier, one-time consumption and expiry.\\n");
} finally {
  await pool.end();
}
