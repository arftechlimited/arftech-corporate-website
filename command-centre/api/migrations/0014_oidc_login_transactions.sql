-- One-time OIDC authorization transactions. PKCE verifiers are encrypted at rest.
BEGIN;

CREATE TABLE oidc_login_transactions (
  state_hash char(64) PRIMARY KEY CHECK (state_hash ~ '^[0-9a-f]{64}$'),
  nonce text NOT NULL CHECK (length(nonce) BETWEEN 43 AND 128),
  code_verifier_ciphertext text NOT NULL,
  code_verifier_iv char(24) NOT NULL CHECK (code_verifier_iv ~ '^[0-9a-f]{24}$'),
  code_verifier_auth_tag char(32) NOT NULL CHECK (code_verifier_auth_tag ~ '^[0-9a-f]{32}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT ck_oidc_login_transaction_ttl
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '10 minutes')
);

CREATE INDEX idx_oidc_login_transactions_expiry
  ON oidc_login_transactions(expires_at);

COMMENT ON TABLE oidc_login_transactions IS
  'Short-lived, one-time OIDC state records. State is hashed and PKCE verifier is AES-256-GCM encrypted.';

COMMIT;
