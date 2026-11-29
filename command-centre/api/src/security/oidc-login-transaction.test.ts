import assert from "node:assert/strict";
import test from "node:test";
import { createOidcLoginTransaction, verifyOidcState, assertOidcTransactionActive } from "./oidc-login-transaction.js";

test("creates high entropy state, nonce and RFC7636 S256 challenge", () => {
  const tx = createOidcLoginTransaction(1_800_000_000_000);
  assert.match(tx.state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(tx.nonce, /^[A-Za-z0-9_-]{43}$/);
  assert.match(tx.codeVerifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(tx.codeChallengeMethod, "S256");
  assert.notEqual(tx.codeChallenge, tx.codeVerifier);
  assertOidcTransactionActive(tx, 1_800_000_001_000);
});

test("rejects mismatched and malformed state", () => {
  const tx = createOidcLoginTransaction();
  assert.equal(verifyOidcState(tx.state, tx.state), true);
  assert.equal(verifyOidcState(tx.state, "x".repeat(43)), false);
  assert.equal(verifyOidcState(tx.state, "bad"), false);
});

test("rejects expired, future-dated and tampered transactions", () => {
  const tx = createOidcLoginTransaction(1_800_000_000_000);
  assert.throws(() => assertOidcTransactionActive(tx, 1_800_000_601_000), /expired/);
  assert.throws(() => assertOidcTransactionActive(tx, 1_799_999_999_000), /expired/);
  assert.throws(() => assertOidcTransactionActive({ ...tx, codeChallenge: "tampered" }, 1_800_000_001_000), /invalid/);
});
