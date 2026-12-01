-- Add the fifth ARFTECH product category without rewriting an existing migration checksum.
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
