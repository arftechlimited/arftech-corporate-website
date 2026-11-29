-- Monetary metadata and per-category, per-currency approval ceilings.
BEGIN;
ALTER TABLE approvals
  ADD COLUMN amount numeric(20,2),
  ADD COLUMN currency char(3),
  ADD CONSTRAINT ck_approvals_amount_currency_pair
    CHECK ((amount IS NULL AND currency IS NULL) OR (amount IS NOT NULL AND currency IS NOT NULL)),
  ADD CONSTRAINT ck_approvals_amount_positive
    CHECK (amount IS NULL OR amount > 0),
  ADD CONSTRAINT ck_approvals_currency_code
    CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$');

CREATE TABLE approval_policy_financial_limits (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL,
  approval_type text NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  max_amount numeric(20,2) NOT NULL CHECK (max_amount > 0),
  required_roles text[] NOT NULL
    CHECK (cardinality(required_roles) BETWEEN 1 AND 4
      AND required_roles <@ ARRAY['super_admin','executive','finance','division_lead']::text[]),
  created_by_user_id uuid NOT NULL,
  updated_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, approval_type, currency),
  FOREIGN KEY (organisation_id, approval_type)
    REFERENCES approval_policies(organisation_id, approval_type) ON DELETE CASCADE,
  FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, updated_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX idx_approval_policy_financial_limits_org
  ON approval_policy_financial_limits(organisation_id, approval_type, currency);
COMMENT ON TABLE approval_policy_financial_limits IS
  'Tenant-scoped per-category currency ceilings and required decision roles; approval requests retain immutable amount/currency snapshots.';
COMMIT;
