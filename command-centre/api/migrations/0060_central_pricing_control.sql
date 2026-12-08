-- Unified Central Admin pricing model.
-- This migration is intentionally additive: legacy BVN/NIN price versions remain
-- untouched until the new API and customer/platform consumers are reviewed.
BEGIN;

CREATE TABLE central_pricing_items (
  item_key text PRIMARY KEY CHECK (item_key ~ '^[A-Z0-9][A-Z0-9_.:-]{1,119}$'),
  service_category text NOT NULL CHECK (service_category IN (
    'airtime', 'data', 'digital_service', 'identity', 'store_product', 'wallet_funding'
  )),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  supplier_cost_kobo bigint CHECK (supplier_cost_kobo IS NULL OR supplier_cost_kobo >= 0),
  markup_method text NOT NULL CHECK (markup_method IN ('percentage', 'fixed')),
  markup_value bigint NOT NULL CHECK (markup_value >= 0),
  customer_price_kobo bigint CHECK (customer_price_kobo IS NULL OR customer_price_kobo >= 0),
  status text NOT NULL DEFAULT 'inactive' CHECK (status IN ('inactive', 'active')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by text NOT NULL,
  approved_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK (
    (status = 'active' AND supplier_cost_kobo IS NOT NULL
      AND customer_price_kobo IS NOT NULL AND approved_by IS NOT NULL
      AND approved_at IS NOT NULL)
    OR status = 'inactive'
  ),
  CHECK (approved_by IS NULL OR approved_by <> updated_by)
);

CREATE INDEX central_pricing_items_category_status_idx
  ON central_pricing_items(service_category, status);

CREATE TABLE central_pricing_proposals (
  id uuid PRIMARY KEY,
  item_key text NOT NULL CHECK (item_key ~ '^[A-Z0-9][A-Z0-9_.:-]{1,119}$'),
  service_category text NOT NULL CHECK (service_category IN (
    'airtime', 'data', 'digital_service', 'identity', 'store_product', 'wallet_funding'
  )),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  supplier_cost_kobo bigint CHECK (supplier_cost_kobo IS NULL OR supplier_cost_kobo >= 0),
  markup_method text NOT NULL CHECK (markup_method IN ('percentage', 'fixed')),
  markup_value bigint NOT NULL CHECK (markup_value >= 0),
  customer_price_kobo bigint CHECK (customer_price_kobo IS NULL OR customer_price_kobo >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'superseded')),
  proposed_by text NOT NULL,
  decided_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CHECK (
    (status IN ('approved', 'rejected', 'superseded') AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
    OR (status = 'pending' AND decided_by IS NULL AND decided_at IS NULL)
  ),
  CHECK (decided_by IS NULL OR decided_by <> proposed_by)
);

CREATE UNIQUE INDEX central_pricing_one_pending_proposal_per_item_idx
  ON central_pricing_proposals(item_key) WHERE status = 'pending';
CREATE INDEX central_pricing_proposals_history_idx
  ON central_pricing_proposals(item_key, created_at DESC);

-- Baseline policy suggestions are deliberately inactive. They do not set
-- supplier costs or activate customer prices, including for BVN/NIN.
CREATE TABLE central_pricing_category_defaults (
  service_category text PRIMARY KEY CHECK (service_category IN (
    'airtime', 'data', 'digital_service', 'identity', 'store_product', 'wallet_funding'
  )),
  markup_method text NOT NULL CHECK (markup_method IN ('percentage', 'fixed')),
  markup_value bigint NOT NULL CHECK (markup_value >= 0),
  is_active boolean NOT NULL DEFAULT false,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO central_pricing_category_defaults
  (service_category, markup_method, markup_value, is_active, updated_by)
VALUES
  ('airtime', 'percentage', 200, false, 'system-baseline'),
  ('data', 'percentage', 500, false, 'system-baseline'),
  ('digital_service', 'percentage', 500, false, 'system-baseline'),
  ('identity', 'percentage', 500, false, 'system-baseline'),
  ('store_product', 'percentage', 0, false, 'system-baseline'),
  ('wallet_funding', 'percentage', 0, false, 'system-baseline');

CREATE TABLE central_pricing_audit_events (
  id uuid PRIMARY KEY,
  item_key text NOT NULL,
  proposal_id uuid REFERENCES central_pricing_proposals(id) ON DELETE RESTRICT,
  actor_subject text NOT NULL,
  action text NOT NULL CHECK (action IN ('proposed', 'approved', 'rejected', 'activated', 'deactivated')),
  old_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  new_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX central_pricing_audit_item_time_idx
  ON central_pricing_audit_events(item_key, occurred_at DESC);

CREATE FUNCTION prevent_central_pricing_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'central_pricing_audit_events_are_append_only';
END;
$$;

CREATE TRIGGER central_pricing_audit_events_immutable
BEFORE UPDATE OR DELETE ON central_pricing_audit_events
FOR EACH ROW EXECUTE FUNCTION prevent_central_pricing_audit_mutation();

COMMIT;
