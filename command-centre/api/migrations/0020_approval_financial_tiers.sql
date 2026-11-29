-- Tiered delegated authority by approval category and currency.
BEGIN;
CREATE TABLE approval_policy_financial_tiers (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL,
  approval_type text NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  tier_number smallint NOT NULL CHECK (tier_number BETWEEN 1 AND 8),
  max_amount numeric(20,2) NOT NULL CHECK (max_amount > 0),
  required_roles text[] NOT NULL CHECK (cardinality(required_roles) BETWEEN 1 AND 4
    AND required_roles <@ ARRAY['super_admin','executive','finance','division_lead']::text[]),
  created_by_user_id uuid NOT NULL,
  updated_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, approval_type, currency, tier_number),
  UNIQUE (organisation_id, approval_type, currency, max_amount),
  FOREIGN KEY (organisation_id, approval_type)
    REFERENCES approval_policies(organisation_id, approval_type) ON DELETE CASCADE,
  FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, updated_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT
);
INSERT INTO approval_policy_financial_tiers
  (id,organisation_id,approval_type,currency,tier_number,max_amount,required_roles,created_by_user_id,updated_by_user_id)
SELECT gen_random_uuid(),organisation_id,approval_type,currency,1,max_amount,required_roles,created_by_user_id,updated_by_user_id
FROM approval_policy_financial_limits;
-- The migrated tier becomes the canonical enforcement record.
DELETE FROM approval_policy_financial_limits;
CREATE INDEX idx_approval_policy_financial_tiers_lookup
  ON approval_policy_financial_tiers(organisation_id,approval_type,currency,max_amount);
COMMENT ON TABLE approval_policy_financial_tiers IS
  'Ordered monetary authority bands. A request uses the first ceiling at or above its amount and requires one listed role.';
COMMIT;
