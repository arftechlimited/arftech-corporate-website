-- Seed the confirmed Zuba dispatch origin from existing ARFTECH catalogue values.
-- This copies the current authoritative product price and legacy stock quantity;
-- it does not invent or increase either value. Products without a valid price
-- or available stock remain unavailable for checkout.
BEGIN;

INSERT INTO public.catalogue_product_locations
  (id, product_id, state, city, stock_location, dispatch_point,
   unit_price, stock_quantity, is_active)
SELECT
  gen_random_uuid(),
  p.id,
  'FCT',
  'Gwagwalada',
  'Zuba warehouse',
  'Zuba, Gwagwalada',
  p.price,
  p.stock_quantity,
  true
FROM public.catalogue_products p
JOIN public.organisations o ON o.id = p.organisation_id
WHERE o.slug = 'arftech-limited'
  AND p.workflow_status = 'approved'
  AND p.is_published = true
  AND p.verified = true
  AND p.payment_enabled = true
  AND p.price IS NOT NULL
  AND p.price > 0
  AND p.stock_quantity > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.catalogue_product_locations existing
    WHERE existing.product_id = p.id
  );

COMMIT;
