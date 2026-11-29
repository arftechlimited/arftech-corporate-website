-- Server-side opaque browser sessions. Only SHA-256 digests are persisted.
BEGIN;

CREATE TABLE web_sessions (
  token_hash char(64) PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  csrf_token_hash char(64) NOT NULL CHECK (csrf_token_hash ~ '^[0-9a-f]{64}$'),
  identity_provider text NOT NULL,
  identity_subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoke_reason text,
  CONSTRAINT fk_web_sessions_identity
    FOREIGN KEY (identity_provider, identity_subject)
    REFERENCES platform_users(identity_provider, identity_subject)
    ON DELETE CASCADE,
  CONSTRAINT ck_web_sessions_expiry CHECK (expires_at > created_at),
  CONSTRAINT ck_web_sessions_revocation CHECK (
    (revoked_at IS NULL AND revoke_reason IS NULL) OR
    (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)
  )
);

CREATE INDEX idx_web_sessions_subject_active
  ON web_sessions(identity_provider, identity_subject, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX idx_web_sessions_expiry
  ON web_sessions(expires_at);

COMMENT ON TABLE web_sessions IS
  'Opaque BFF browser sessions. Raw session and CSRF tokens are never stored; only SHA-256 digests are persisted.';

COMMIT;
