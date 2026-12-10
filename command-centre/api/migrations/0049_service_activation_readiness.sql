-- Separate service activation from markup approval and fail closed until provider readiness is verified.
BEGIN;

ALTER TABLE digital_service_catalog
  ADD COLUMN IF NOT EXISTS provider_readiness_status text NOT NULL DEFAULT 'unverified'
    CHECK (provider_readiness_status IN ('unverified','review_pending','verified','rejected')),
  ADD COLUMN IF NOT EXISTS activation_proposed_by text,
  ADD COLUMN IF NOT EXISTS activation_proposed_at timestamptz,
  ADD COLUMN IF NOT EXISTS activation_approved_by text,
  ADD COLUMN IF NOT EXISTS activation_approved_at timestamptz;

-- Existing catalogue rows are intentionally unverified and disabled.
UPDATE digital_service_catalog
SET status = 'disabled',
    provider_readiness_status = 'unverified',
    activation_proposed_by = NULL,
    activation_proposed_at = NULL,
    activation_approved_by = NULL,
    activation_approved_at = NULL;

CREATE INDEX IF NOT EXISTS digital_service_catalog_activation_idx
  ON digital_service_catalog (status, provider_readiness_status);

COMMENT ON COLUMN digital_service_catalog.provider_readiness_status IS
  'Must be verified by a separate provider onboarding/readiness process before service activation can be requested.';
COMMENT ON COLUMN digital_service_catalog.status IS
  'Service visibility state; approval requires verified provider readiness and independent super-admin approval.';

COMMIT;
