-- Provider readiness is a separate, auditable review before service activation.
-- No provider is marked verified by this migration.
BEGIN;

ALTER TABLE digital_service_catalog
  ADD COLUMN IF NOT EXISTS provider_readiness_proposed_by text,
  ADD COLUMN IF NOT EXISTS provider_readiness_proposed_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_evidence_reference text,
  ADD COLUMN IF NOT EXISTS provider_readiness_rejected_by text,
  ADD COLUMN IF NOT EXISTS provider_readiness_rejected_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_readiness_review_note text;

ALTER TABLE digital_service_catalog
  ADD CONSTRAINT digital_service_catalog_readiness_review_check
  CHECK (
    (provider_readiness_status = 'pending_review'
      AND provider_readiness_proposed_by IS NOT NULL
      AND provider_readiness_proposed_at IS NOT NULL
      AND provider_code IS NOT NULL
      AND provider_evidence_reference IS NOT NULL)
    OR provider_readiness_status <> 'pending_review'
  );

CREATE INDEX IF NOT EXISTS digital_service_catalog_readiness_idx
  ON digital_service_catalog (provider_readiness_status, provider_readiness_proposed_at);

COMMIT;
