import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { OidcLoginTransaction } from "./oidc-login-transaction.js";

export interface OidcTransactionSqlClient {
  query<Row = unknown>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

interface StoredTransaction {
  nonce: string;
  code_verifier_ciphertext: string;
  code_verifier_iv: string;
  code_verifier_auth_tag: string;
  created_at: Date | string;
  expires_at: Date | string;
  invitation_token_hash: string | null;
}

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function encryptionKey(value: string): Buffer {
  if (typeof value !== "string" || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error("oidc_transaction_encryption_key_must_be_32_byte_hex");
  }
  return Buffer.from(value, "hex");
}

/** PostgreSQL one-time OIDC transaction storage; PKCE verifiers are AEAD-encrypted. */
export class PostgresOidcTransactionStore {
  private readonly key: Buffer;

  constructor(private readonly db: OidcTransactionSqlClient, keyHex: string) {
    this.key = encryptionKey(keyHex);
  }

  async create(transaction: OidcLoginTransaction, browserBinding: string): Promise<void> {
    const created = Date.parse(transaction.createdAt);
    const expires = Date.parse(transaction.expiresAt);
    if (!/^[A-Za-z0-9_-]{43}$/.test(browserBinding) ||
        !/^[A-Za-z0-9_-]{43}$/.test(transaction.state) ||
        !/^[A-Za-z0-9_-]{43}$/.test(transaction.nonce) ||
        !/^[A-Za-z0-9_-]{43}$/.test(transaction.codeVerifier) ||
        transaction.codeChallengeMethod !== "S256" ||
        transaction.codeChallenge !== createHash("sha256").update(transaction.codeVerifier, "ascii").digest("base64url") ||
        !Number.isFinite(created) || !Number.isFinite(expires) ||
        expires <= created || expires - created > 10 * 60 * 1000 ||\n        (transaction.invitationTokenHash !== undefined && !/^[0-9a-f]{64}$/.test(transaction.invitationTokenHash))) {
      throw new Error("invalid_oidc_login_transaction");
    }

    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(transaction.codeVerifier, "utf8"),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    await this.db.query(
      `INSERT INTO oidc_login_transactions
        (state_hash, nonce, code_verifier_ciphertext, code_verifier_iv,
         code_verifier_auth_tag, created_at, expires_at, browser_binding_hash, invitation_token_hash)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8, $9)`,
      [digest(transaction.state), transaction.nonce, ciphertext.toString("base64"),
        iv.toString("hex"), authTag.toString("hex"), transaction.createdAt, transaction.expiresAt, digest(browserBinding), transaction.invitationTokenHash ?? null],
    );
  }

  /** Atomically consumes state: replayed callbacks cannot retrieve the same transaction twice. */
  async consume(state: string, browserBinding: string): Promise<OidcLoginTransaction | null> {
    if (typeof state !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(state) ||
        typeof browserBinding !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(browserBinding)) return null;
    const result = await this.db.query<StoredTransaction>(
      `DELETE FROM oidc_login_transactions
       WHERE state_hash = $1 AND browser_binding_hash = $2 AND expires_at > now()
       RETURNING nonce, code_verifier_ciphertext, code_verifier_iv,
                 code_verifier_auth_tag, created_at, expires_at, invitation_token_hash`,
      [digest(state), digest(browserBinding)],
    );
    const row = result.rows[0];
    if (!row) return null;

    try {
      const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(row.code_verifier_iv, "hex"));
      decipher.setAuthTag(Buffer.from(row.code_verifier_auth_tag, "hex"));
      const verifier = Buffer.concat([
        decipher.update(Buffer.from(row.code_verifier_ciphertext, "base64")),
        decipher.final(),
      ]).toString("utf8");
      const createdAt = new Date(row.created_at).toISOString();
      const expiresAt = new Date(row.expires_at).toISOString();
      if (!/^[A-Za-z0-9_-]{43}$/.test(verifier)) return null;
      return {
        state, nonce: row.nonce, codeVerifier: verifier,
        codeChallenge: createHash("sha256").update(verifier, "ascii").digest("base64url"),
        codeChallengeMethod: "S256", createdAt, expiresAt,\n        ...(row.invitation_token_hash ? { invitationTokenHash: row.invitation_token_hash } : {}),
      };
    } catch {
      // The row is already consumed. Never permit a corrupted record to be replayed.
      return null;
    }
  }

  async purgeExpired(): Promise<number> {
    const result = await this.db.query<{ state_hash: string }>(
      "DELETE FROM oidc_login_transactions WHERE expires_at <= now() RETURNING state_hash",
    );
    return result.rows.length;
  }
}
