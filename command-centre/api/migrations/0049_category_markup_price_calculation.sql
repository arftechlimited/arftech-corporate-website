-- Make approved category markup a real selling-price calculation.
-- Existing approved prices remain fixed overrides; new category-markup prices
-- require a supplier cost and use the category's independently approved markup.
BEGIN;

ALTER TABLE digital_service_price_versions
  DROP CONSTRAINT IF EXISTS digital_service_price_versions_service_code_check;

ALTER TABLE digital_service_price_versions
  ADD CONSTRAINT digital_service_price_versions_service_code_fkey
  FOREIGN KEY (service_code) REFERENCES digital_service_catalog(service_code);

ALTER TABLE digital_service_price_versions
  ADD COLUMN pricing_mode text NOT NULL DEFAULT 'fixed_override'
    CHECK (pricing_mode IN ('category_markup','fixed_override'));

ALTER TABLE digital_service_price_versions
  ALTER COLUMN customer_price_kobo DROP NOT NULL;

ALTER TABLE digital_service_price_versions
  ADD CONSTRAINT digital_service_price_versions_pricing_mode_check
  CHECK (
    (pricing_mode = 'fixed_override' AND customer_price_kobo IS NOT NULL
      AND customer_price_kobo >= provider_cost_kobo)
    OR
    (pricing_mode = 'category_markup' AND customer_price_kobo IS NULL)
  );

COMMENT ON COLUMN digital_service_price_versions.pricing_mode IS
  'category_markup calculates supplier cost plus the approved category markup; fixed_override uses the independently approved customer price.';

COMMIT;
