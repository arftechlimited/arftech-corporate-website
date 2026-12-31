-- ID Finder has its own operation-level tariff evidence and approval boundary.
-- No rows are seeded: existing broad NIN/BVN categories do not prove individual provider mappings.
BEGIN;

CREATE TABLE IF NOT EXISTS idfinder_tariff_operations (
  operation_code text PRIMARY KEY CHECK (operation_code IN ('NIN_VERIFICATION','BVN_VERIFICATION')),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 2 AND 120),
  provider_code text NOT NULL CHECK (provider_code ~ '^[A-Za-z0-9_.-]{2,80}$'),
  provider_mapping_version text NOT NULL CHECK (provider_mapping_version ~ '^[A-Za-z0-9_.-]{1,40}$'),
  provider_readiness_status text NOT NULL DEFAULT 'unverified'
    CHECK (provider_readiness_status IN ('unverified','pending_review','verified','rejected')),
  provider_evidence_reference text,
  provider_evidence_sha256 char(64),
  provider_verified_by text,
  provider_verified_at timestamptz,
  supplier_cost_kobo bigint CHECK (supplier_cost_kobo > 0),
  supplier_cost_evidence_reference text,
  supplier_cost_evidence_sha256 char(64),
  supplier_cost_verified_by text,
  supplier_cost_verified_at timestamptz,
  markup_percent numeric(7,3) NOT NULL DEFAULT 20 CHECK (markup_percent = 20),
  markup_approval_status text NOT NULL DEFAULT 'pending'
    CHECK (markup_approval_status IN ('pending','approved','rejected')),
  markup_proposed_by text,
  markup_approved_by text,
  markup_approval_reference text,
  markup_approval_sha256 char(64),
  markup_approved_at timestamptz,
  customer_price_kobo bigint CHECK (customer_price_kobo > 0),
  price_version bigint NOT NULL DEFAULT 1 CHECK (price_version > 0),
  publication_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT idfinder_provider_evidence_hash_valid CHECK (
    provider_evidence_sha256 IS NULL OR provider_evidence_sha256 ~ '^[a-fA-F0-9]{64}$'
  ),
  CONSTRAINT idfinder_supplier_evidence_hash_valid CHECK (
    supplier_cost_evidence_sha256 IS NULL OR supplier_cost_evidence_sha256 ~ '^[a-fA-F0-9]{64}$'
  ),
  CONSTRAINT idfinder_markup_evidence_hash_valid CHECK (
    markup_approval_sha256 IS NULL OR markup_approval_sha256 ~ '^[a-fA-F0-9]{64}$'
  ),
  CONSTRAINT idfinder_provider_verification_complete CHECK (
    provider_readiness_status <> 'verified'
    OR (provider_evidence_reference IS NOT NULL AND provider_evidence_sha256 IS NOT NULL
        AND provider_verified_by IS NOT NULL AND provider_verified_at IS NOT NULL)
  ),
  CONSTRAINT idfinder_supplier_cost_evidence_complete CHECK (
    supplier_cost_kobo IS NULL
    OR (supplier_cost_evidence_reference IS NOT NULL AND supplier_cost_evidence_sha256 IS NOT NULL
        AND supplier_cost_verified_by IS NOT NULL AND supplier_cost_verified_at IS NOT NULL)
  ),
  CONSTRAINT idfinder_markup_approval_complete CHECK (
    markup_approval_status <> 'approved'
    OR (markup_proposed_by IS NOT NULL AND markup_approved_by IS NOT NULL
        AND markup_approval_reference IS NOT NULL AND markup_approval_sha256 IS NOT NULL
        AND markup_approved_at IS NOT NULL AND markup_proposed_by <> markup_approved_by)
  ),
  CONSTRAINT idfinder_price_formula_valid CHECK (
    customer_price_kobo IS NULL OR
    (supplier_cost_kobo IS NOT NULL AND customer_price_kobo = CEIL(supplier_cost_kobo::numeric * 120 / 100)::bigint)
  ),
  CONSTRAINT idfinder_publication_gate CHECK (
    NOT publication_enabled OR
    (provider_readiness_status='verified' AND supplier_cost_kobo IS NOT NULL
     AND markup_approval_status='approved' AND customer_price_kobo IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS idfinder_tariff_operation_audit (
  id uuid PRIMARY KEY,
  operation_code text NOT NULL REFERENCES idfinder_tariff_operations(operation_code),
  event_type text NOT NULL CHECK (event_type IN (
    'provider_review_requested','provider_verified','provider_rejected',
    'supplier_cost_verified','markup_proposed','markup_approved','markup_rejected',
    'publication_enabled','publication_disabled'
  )),
  actor_subject text NOT NULL,
  evidence_reference text,
  evidence_sha256 char(64),
  reason text NOT NULL CHECK (length(trim(reason)) >= 10),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idfinder_tariff_operation_audit_history
  ON idfinder_tariff_operation_audit(operation_code, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_idfinder_tariff_operation_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'idfinder_tariff_operation_audit is append-only';
END;
$$;

DROP TRIGGER IF EXISTS idfinder_tariff_operation_audit_immutable ON idfinder_tariff_operation_audit;
CREATE TRIGGER idfinder_tariff_operation_audit_immutable
  BEFORE UPDATE OR DELETE ON idfinder_tariff_operation_audit
  FOR EACH ROW EXECUTE FUNCTION prevent_idfinder_tariff_operation_audit_mutation();

COMMIT;
