import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { createOidcLoginTransaction } from "./oidc-login-transaction.js";
import { PostgresOidcTransactionStore } from "./postgres-oidc-transaction-store.js";

test("requires a 32-byte hexadecimal encryption key", () => {
  assert.throws(() => new PostgresOidcTransactionStore({ query: async () => ({ rows: [] }) }, "bad"));
});

test("persists hashed state and atomically consumes/decrypts PKCE verifier", async () => {
  const rows = new Map();
  const db = {
    async query(sql: string, values: readonly unknown[] = []) {
      if (sql.includes("INSERT INTO oidc_login_transactions")) {
        rows.set(values[0], {
          nonce: values[1], code_verifier_ciphertext: values[2],
          code_verifier_iv: values[3], code_verifier_auth_tag: values[4],
          created_at: values[5], expires_at: values[6], browser_binding_hash: values[7], invitation_token_hash: values[8] ?? null,
        });
        return { rows: [] };
      }
      if (sql.includes("DELETE FROM oidc_login_transactions") && sql.includes("RETURNING nonce")) {
        const row = rows.get(values[0]);
        const bindingMatches = row && row.browser_binding_hash === values[1];
        if (bindingMatches) rows.delete(values[0]);
        return { rows: bindingMatches ? [row] : [] };
      }
      if (sql.includes("DELETE FROM oidc_login_transactions")) {
        const count = rows.size;
        rows.clear();
        return { rows: Array.from({ length: count }, () => ({ state_hash: "x" })) };
      }
      throw new Error("unexpected_query");
    },
  };
  const key = randomBytes(32).toString("hex");
  const store = new PostgresOidcTransactionStore(db, key);
  const tx = createOidcLoginTransaction();
  const browserBinding = randomBytes(32).toString("base64url");
  await store.create(tx, browserBinding);
  assert.equal(rows.size, 1);
  assert.notEqual([...rows.keys()][0], tx.state);
  assert.equal(await store.consume(tx.state, randomBytes(32).toString("base64url")), null);
  const restored = await store.consume(tx.state, browserBinding);
  assert.equal(restored?.nonce, tx.nonce);
  assert.equal(restored?.codeVerifier, tx.codeVerifier);
  assert.equal(await store.consume(tx.state, browserBinding), null);
});

test("binds a hashed invitation token to the one-time browser transaction", async () => {
  const rows = new Map();
  const db = { async query(sql: string, values: readonly unknown[] = []) {
    if (sql.includes("INSERT INTO oidc_login_transactions")) {
      rows.set(values[0], { nonce: values[1], code_verifier_ciphertext: values[2], code_verifier_iv: values[3], code_verifier_auth_tag: values[4], created_at: values[5], expires_at: values[6], invitation_token_hash: values[8] ?? null });
      return { rows: [] };
    }
    if (sql.includes("RETURNING nonce")) { const row=rows.get(values[0]);if(row)rows.delete(values[0]);return {rows:row?[row]:[]}; }
    throw new Error("unexpected_query");
  }};
  const store=new PostgresOidcTransactionStore(db,randomBytes(32).toString("hex"));
  const tx={...createOidcLoginTransaction(),invitationTokenHash:"a".repeat(64)};
  const binding=randomBytes(32).toString("base64url");await store.create(tx,binding);
  const restored=await store.consume(tx.state,binding);
  assert.equal(restored?.invitationTokenHash,"a".repeat(64));
  await assert.rejects(store.create({...createOidcLoginTransaction(),invitationTokenHash:"bad"},binding),/invalid/);
});

test("rejects invalid transaction before persistence", async () => {
  const store = new PostgresOidcTransactionStore({ query: async () => ({ rows: [] }) }, randomBytes(32).toString("hex"));
  const tx = createOidcLoginTransaction();
  await assert.rejects(store.create({ ...tx, codeChallenge: "tampered" }, randomBytes(32).toString("base64url")), /invalid/);
});
