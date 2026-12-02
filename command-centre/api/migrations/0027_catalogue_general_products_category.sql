-- Align the database category constraint with the API's accepted catalogue categories.
-- Forward-only migration: does not rewrite existing product rows.
BEGIN;

ALTER TABLE catalogue_products
  DROP CONSTRAINT IF EXISTS catalogue_products_category_check;

ALTER TABLE catalogue_products
  ADD CONSTRAINT catalogue_products_category_check
  CHECK (category IN (
    'Agriculture',
    'Health and wellness',
    'Phones and accessories',
    'ICT infrastructure',
    'General Products & Supplies'
  ));

COMMIT;
