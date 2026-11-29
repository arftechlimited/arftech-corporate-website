import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export interface SessionSqlClient {
  query<Row = unknown>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface CreateWebSessionInput {
  identityProvider: string;
  identitySubject: string;
  ttlSeconds?: number;
}

export interface CreatedWebSession {
  sessionToken: string;
  csrfToken: string;
  expiresAt: string;
}

export interface ActiveWebSession {
  identityProvider: string;
  identitySubject: string;
  expiresAt: string;
}

interface SessionRow {
  identity_provider: string;
  identity_subject: string;
  expires_at: Date | string;
  csrf_token_hash?: string;
}

const DEFAULT_TTL_SECONDS = 8 * 60 * 60;
const MIN_TTL_SECONDS = 5 * 60;
const MAX_TTL_SECONDS = 24 * 60 * 60;

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function validIdentityPart(value: string, maxLength: number): boolean {
  return typeof value === "string" && value.length > 0 &&
    value.length <= maxLength && value.trim() === value;
}

/**
 * PostgreSQL-backed opaque BFF sessions. The browser receives random tokens;
 * only SHA-256 digests are persisted. This store deliberately does not implement
 * OIDC redirects or expose credentials through API routes.
 */
export class PostgresWebSessionStore {
  constructor(private readonly db: SessionSqlClient) {}

  async create(input: CreateWebSessionInput): Promise<CreatedWebSession> {
    if (!validIdentityPart(input.identityProvider, 160) ||
        !validIdentityPart(input.identitySubject, 255)) {
      throw new Error("invalid_session_identity");
    }
    const ttlSeconds = input.ttlSeconds ?? DEFAULT_TTL_SECONDS;
    if (!Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < MIN_TTL_SECONDS || ttlSeconds > MAX_TTL_SECONDS) {
      throw new Error("invalid_session_ttl");
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

    await this.db.query(
      `INSERT INTO web_sessions
        (token_hash, csrf_token_hash, identity_provider, identity_subject, expires_at)
       VALUES ($1, $2, $3, $4, $5::timestamptz)`,
      [digest(sessionToken), digest(csrfToken), input.identityProvider, input.identitySubject, expiresAt],
    );

    return { sessionToken, csrfToken, expiresAt };
  }

  async resolve(sessionToken: string): Promise<ActiveWebSession | null> {
    if (typeof sessionToken !== "string" || sessionToken.length > 256) return null;
    const tokenHash = digest(sessionToken);
    const result = await this.db.query<SessionRow>(
      `SELECT identity_provider, identity_subject, expires_at
       FROM web_sessions
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
       LIMIT 1`,
      [tokenHash],
    );
    const row = result.rows[0];
    if (!row) return null;

    await this.db.query(
      "UPDATE web_sessions SET last_seen_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash],
    );

    return {
      identityProvider: row.identity_provider,
      identitySubject: row.identity_subject,
      expiresAt: new Date(row.expires_at).toISOString(),
    };
  }

  async verifyCsrf(sessionToken: string, csrfToken: string): Promise<boolean> {
    if (typeof sessionToken !== "string" || sessionToken.length > 256 ||
        typeof csrfToken !== "string" || csrfToken.length > 256) return false;

    const result = await this.db.query<SessionRow>(
      `SELECT csrf_token_hash
       FROM web_sessions
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
       LIMIT 1`,
      [digest(sessionToken)],
    );
    const expected = result.rows[0]?.csrf_token_hash;
    if (typeof expected !== "string" || !/^[0-9a-f]{64}$/.test(expected)) return false;

    const actual = digest(csrfToken);
    return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"));
  }

  async revoke(sessionToken: string, reason = "user_logout"): Promise<boolean> {
    if (typeof sessionToken !== "string" || sessionToken.length > 256) return false;
    if (!validIdentityPart(reason, 80)) throw new Error("invalid_session_revoke_reason");
    const result = await this.db.query<{ token_hash: string }>(
      `UPDATE web_sessions
       SET revoked_at = now(), revoke_reason = $2
       WHERE token_hash = $1 AND revoked_at IS NULL
       RETURNING token_hash`,
      [digest(sessionToken), reason],
    );
    return result.rows.length === 1;
  }

  async revokeAllForIdentity(identityProvider: string, identitySubject: string, reason = "administrator_revocation"): Promise<number> {
    if (!validIdentityPart(identityProvider, 160) ||
        !validIdentityPart(identitySubject, 255) ||
        !validIdentityPart(reason, 80)) {
      throw new Error("invalid_session_revocation_input");
    }
    const result = await this.db.query<{ token_hash: string }>(
      `UPDATE web_sessions
       SET revoked_at = now(), revoke_reason = $3
       WHERE identity_provider = $1 AND identity_subject = $2 AND revoked_at IS NULL
       RETURNING token_hash`,
      [identityProvider, identitySubject, reason],
    );
    return result.rows.length;
  }
}
