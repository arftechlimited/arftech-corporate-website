-- Preserve the markup used by each approved category-markup price version.
-- Category markup publication creates new immutable versions instead of repricing old ones.
BEGIN;

ALTER TABLE digital_service_price_versions
  ADD COLUMN markup_percent_snapshot NUMERIC(7,3);

UPDATE digital_service_price_versions p
SET markup_percent_snapshot = c.markup_percent
FROM digital_service_catalog s
JOIN digital_service_categories c ON c.category_code = s.category_code
WHERE s.service_code = p.service_code
  AND p.pricing_mode = 'category_markup'
  AND p.status = 'approved';

ALTER TABLE digital_service_price_versions
  ADD CONSTRAINT digital_service_price_versions_approved_markup_snapshot_check
  CHECK (
    status <> 'approved'
    OR pricing_mode <> 'category_markup'
    OR markup_percent_snapshot IS NOT NULL
  );

COMMIT;
