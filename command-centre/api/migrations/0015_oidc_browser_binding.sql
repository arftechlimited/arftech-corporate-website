-- Bind every OIDC authorization response to the browser that initiated it.
-- Existing in-flight transactions are invalidated when this security requirement is introduced.
BEGIN;
DELETE FROM oidc_login_transactions;
ALTER TABLE oidc_login_transactions
  ADD COLUMN browser_binding_hash char(64) NOT NULL
  CHECK (browser_binding_hash ~ '^[0-9a-f]{64}$');
COMMIT;
