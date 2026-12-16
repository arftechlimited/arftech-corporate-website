-- Per-option percentage markup for NIN/BVN self-service printing.
-- No options are seeded: provider option codes and supplier costs require verified evidence.
CREATE TABLE IF NOT EXISTS identity_printing_options (
  id uuid PRIMARY KEY,
  service_family text NOT NULL CHECK (service_family IN ('NIN','BVN')),
  provider_field_code text NOT NULL,
  display_name text NOT NULL,
  description text,
  provider_evidence_reference text NOT NULL,
  provider_status text NOT NULL DEFAULT 'unverified'
    CHECK (provider_status IN ('unverified','verified','rejected')),
  supplier_cost_kobo bigint CHECK (supplier_cost_kobo IS NULL OR supplier_cost_kobo > 0),
  supplier_cost_evidence_reference text,
  supplier_cost_verified_by text,
  supplier_cost_verified_at timestamptz,
  is_available boolean NOT NULL DEFAULT false,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(service_family, provider_field_code),
  CHECK (
    (supplier_cost_kobo IS NULL AND supplier_cost_evidence_reference IS NULL
      AND supplier_cost_verified_by IS NULL AND supplier_cost_verified_at IS NULL)
    OR
    (supplier_cost_kobo IS NOT NULL AND supplier_cost_evidence_reference IS NOT NULL
      AND supplier_cost_verified_by IS NOT NULL AND supplier_cost_verified_at IS NOT NULL)
  ),
  CHECK (NOT is_available OR (provider_status='verified' AND supplier_cost_kobo IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS identity_printing_markup_proposals (
  id uuid PRIMARY KEY,
  option_id uuid NOT NULL REFERENCES identity_printing_options(id),
  proposed_markup_percent numeric(7,3) NOT NULL CHECK (proposed_markup_percent >= 0 AND proposed_markup_percent <= 500),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','superseded')),
  proposed_by text NOT NULL,
  proposed_at timestamptz NOT NULL DEFAULT now(),
  decided_by text,
  decided_at timestamptz,
  decision_reason text,
  CHECK (
    (status='pending' AND decided_by IS NULL AND decided_at IS NULL AND decision_reason IS NULL)
    OR (status IN ('approved','rejected','superseded') AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND length(trim(decision_reason)) >= 10)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS identity_printing_one_pending_markup_per_option
  ON identity_printing_markup_proposals(option_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS identity_printing_markup_history
  ON identity_printing_markup_proposals(option_id, proposed_at DESC);

CREATE TABLE IF NOT EXISTS identity_printing_option_audit (
  id uuid PRIMARY KEY,
  option_id uuid NOT NULL REFERENCES identity_printing_options(id),
  event_type text NOT NULL CHECK (event_type IN (
    'option_created','provider_verified','provider_rejected',
    'supplier_cost_verified','markup_proposed','markup_approved','markup_rejected',
    'customer_price_recalculated','option_enabled','option_disabled'
  )),
  supplier_cost_kobo bigint,
  markup_percent numeric(7,3),
  calculated_customer_price_kobo bigint,
  actor_subject text NOT NULL,
  evidence_reference text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS identity_printing_option_audit_history
  ON identity_printing_option_audit(option_id, created_at DESC);
CREATE OR REPLACE FUNCTION prevent_identity_printing_option_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'identity_printing_option_audit is append-only';
END;
$$;
DROP TRIGGER IF EXISTS identity_printing_option_audit_immutable ON identity_printing_option_audit;
CREATE TRIGGER identity_printing_option_audit_immutable
  BEFORE UPDATE OR DELETE ON identity_printing_option_audit
  FOR EACH ROW EXECUTE FUNCTION prevent_identity_printing_option_audit_mutation();
