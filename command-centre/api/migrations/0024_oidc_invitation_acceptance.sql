-- Bind invitation acceptance to one OIDC transaction and one verified email identity.
BEGIN;
ALTER TABLE organisation_invitations
  ADD COLUMN invitation_token_hash char(64) UNIQUE
    CHECK (invitation_token_hash IS NULL OR invitation_token_hash ~ '^[0-9a-f]{64}$');
ALTER TABLE oidc_login_transactions
  ADD COLUMN invitation_token_hash char(64)
    CHECK (invitation_token_hash IS NULL OR invitation_token_hash ~ '^[0-9a-f]{64}$');
CREATE INDEX idx_oidc_invitation_token_hash
  ON oidc_login_transactions(invitation_token_hash)
  WHERE invitation_token_hash IS NOT NULL;
COMMENT ON COLUMN organisation_invitations.invitation_token_hash IS
  'SHA-256 digest of a single-use 256-bit invitation secret; plaintext is disclosed only once.';
COMMIT;
