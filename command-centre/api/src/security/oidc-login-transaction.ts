import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export interface OidcLoginTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  createdAt: string;
  expiresAt: string;
  invitationTokenHash?: string;
}

const TRANSACTION_TTL_MS = 10 * 60 * 1000;

function base64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

/** Creates high-entropy OIDC state, nonce and PKCE S256 values. */
export function createOidcLoginTransaction(now = Date.now()): OidcLoginTransaction {
  const state = base64url(randomBytes(32));
  const nonce = base64url(randomBytes(32));
  // RFC 7636 verifier length is 43–128 unreserved characters.
  const codeVerifier = base64url(randomBytes(32));
  const codeChallenge = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  return {
    state,
    nonce,
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: "S256",
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + TRANSACTION_TTL_MS).toISOString(),
  };
}

/** Constant-time state comparison after strict input validation. */
export function verifyOidcState(expected: string, received: string): boolean {
  if (typeof expected !== "string" || typeof received !== "string" ||
      expected.length !== 43 || received.length !== 43 ||
      !/^[A-Za-z0-9_-]+$/.test(expected) || !/^[A-Za-z0-9_-]+$/.test(received)) {
    return false;
  }
  const left = Buffer.from(expected, "ascii");
  const right = Buffer.from(received, "ascii");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Reject expired transactions and malformed/non-opaque values before token exchange. */
export function assertOidcTransactionActive(
  transaction: OidcLoginTransaction,
  now = Date.now(),
): void {
  if (!transaction || typeof transaction !== "object" ||
      !/^[A-Za-z0-9_-]{43}$/.test(transaction.state) ||
      !/^[A-Za-z0-9_-]{43}$/.test(transaction.nonce) ||
      !/^[A-Za-z0-9_-]{43}$/.test(transaction.codeVerifier) ||
      transaction.codeChallengeMethod !== "S256" ||
      transaction.codeChallenge !== createHash("sha256").update(transaction.codeVerifier, "ascii").digest("base64url")) {
    throw new Error("invalid_oidc_login_transaction");
  }
  const created = Date.parse(transaction.createdAt);
  const expires = Date.parse(transaction.expiresAt);
  if (!Number.isFinite(created) || !Number.isFinite(expires) ||
      created > now || expires <= now || expires - created > TRANSACTION_TTL_MS) {
    throw new Error("oidc_login_transaction_expired");
  }
}
