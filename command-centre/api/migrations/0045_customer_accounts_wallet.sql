-- ARFTECH public customer identity and wallet foundation.
-- This migration is additive. It does not alter staff identities or enable payments.
-- Apply only through the reviewed migration process after a verified backup.

BEGIN;

CREATE TABLE customer_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  normalized_email text NOT NULL,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending_verification'
    CHECK (status IN ('pending_verification', 'active', 'suspended', 'closed')),
  email_verified_at timestamptz,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  last_signed_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_accounts_normalized_email UNIQUE (normalized_email),
  CONSTRAINT ck_customer_accounts_email_normalized
    CHECK (normalized_email = lower(btrim(email))),
  CONSTRAINT ck_customer_accounts_verification_state
    CHECK (
      (status = 'pending_verification' AND email_verified_at IS NULL)
      OR status <> 'pending_verification'
    )
);

CREATE TABLE customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  user_agent text,
  CONSTRAINT ck_customer_sessions_expiry CHECK (expires_at > created_at),
  CONSTRAINT ck_customer_sessions_token_hash CHECK (octet_length(token_hash) = 32)
);

CREATE INDEX idx_customer_sessions_customer_active
  ON customer_sessions (customer_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE customer_email_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT ck_customer_email_tokens_expiry CHECK (expires_at > created_at),
  CONSTRAINT ck_customer_email_tokens_hash CHECK (octet_length(token_hash) = 32)
);

CREATE INDEX idx_customer_email_tokens_customer_purpose
  ON customer_email_tokens (customer_id, purpose, expires_at DESC)
  WHERE consumed_at IS NULL;

CREATE TABLE customer_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL UNIQUE REFERENCES customer_accounts(id) ON DELETE RESTRICT,
  CONSTRAINT uq_customer_wallets_id_customer UNIQUE (id, customer_id),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  balance_kobo bigint NOT NULL DEFAULT 0 CHECK (balance_kobo >= 0),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'frozen', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customer_wallet_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES customer_wallets(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('credit', 'debit', 'reversal')),
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  balance_after_kobo bigint NOT NULL CHECK (balance_after_kobo >= 0),
  reference text NOT NULL,
  idempotency_key text NOT NULL,
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_wallet_ledger_idempotency UNIQUE (customer_id, idempotency_key),
  CONSTRAINT uq_customer_wallet_ledger_reference UNIQUE (reference),
  CONSTRAINT fk_customer_wallet_ledger_owner
    FOREIGN KEY (wallet_id, customer_id)
    REFERENCES customer_wallets(id, customer_id) ON DELETE RESTRICT
);

CREATE INDEX idx_customer_wallet_ledger_history
  ON customer_wallet_ledger (customer_id, created_at DESC, id DESC);

CREATE TABLE customer_paystack_fundings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE RESTRICT,
  wallet_id uuid NOT NULL REFERENCES customer_wallets(id) ON DELETE RESTRICT,
  reference text NOT NULL UNIQUE,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  status text NOT NULL DEFAULT 'initialized'
    CHECK (status IN ('initialized', 'pending', 'successful', 'failed', 'abandoned')),
  authorization_url text,
  paystack_transaction_id text UNIQUE,
  verified_at timestamptz,
  credited_ledger_id uuid UNIQUE REFERENCES customer_wallet_ledger(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_customer_paystack_funding_wallet_owner
    FOREIGN KEY (wallet_id, customer_id)
    REFERENCES customer_wallets(id, customer_id) ON DELETE RESTRICT,
  CONSTRAINT ck_customer_paystack_funding_credit_state
    CHECK (
      (status = 'successful' AND verified_at IS NOT NULL AND credited_ledger_id IS NOT NULL)
      OR status <> 'successful'
    )
);

CREATE INDEX idx_customer_paystack_fundings_customer
  ON customer_paystack_fundings (customer_id, created_at DESC);

CREATE FUNCTION prevent_customer_wallet_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'customer wallet ledger entries are append-only';
END;
$$;

CREATE TRIGGER trg_customer_wallet_ledger_immutable
BEFORE UPDATE OR DELETE ON customer_wallet_ledger
FOR EACH ROW EXECUTE FUNCTION prevent_customer_wallet_ledger_mutation();

COMMENT ON TABLE customer_accounts IS
  'Public customer identities are isolated from platform_users and Command Centre staff authorization.';
COMMENT ON TABLE customer_wallets IS
  'Customer-held ARFTECH wallet balances in NGN kobo; distinct from ARFTECH provider/vendor balances.';
COMMENT ON TABLE customer_wallet_ledger IS
  'Append-only customer wallet ledger. Every balance mutation must occur with its ledger insert in one database transaction.';
COMMENT ON TABLE customer_paystack_fundings IS
  'Paystack funding attempts. A successful record must reference its verified, unique wallet credit.';

COMMIT;
