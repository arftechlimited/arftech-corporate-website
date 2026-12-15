-- Give every digital-service price version a stable, per-service monotonic number.
-- Existing rows are backfilled in approval/creation order; no price or status is changed.
BEGIN;

ALTER TABLE digital_service_price_versions
  ADD COLUMN version BIGINT;

WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY service_code
           ORDER BY COALESCE(approved_at, created_at), created_at, id
         )::BIGINT AS version_number
  FROM digital_service_price_versions
)
UPDATE digital_service_price_versions p
SET version = ranked.version_number
FROM ranked
WHERE ranked.id = p.id;

ALTER TABLE digital_service_price_versions
  ALTER COLUMN version SET NOT NULL;

ALTER TABLE digital_service_price_versions
  ADD CONSTRAINT digital_service_price_versions_service_version_unique
  UNIQUE (service_code, version);

COMMIT;
