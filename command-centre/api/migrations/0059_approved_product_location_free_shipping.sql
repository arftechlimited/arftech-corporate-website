-- Apply only the two explicitly approved product/location free-shipping entitlements.
-- The column migration defaults every existing location to paid delivery.
-- Exact IDs plus identity guards prevent widening eligibility to an entire warehouse.
BEGIN;

DO $$
DECLARE
  matched_count integer;
BEGIN
  SELECT count(*)
    INTO matched_count
  FROM public.catalogue_product_locations
  WHERE (
    id = '1af609f9-ca91-423f-9dcf-7bbda74c6724'::uuid
    AND product_id = '4ca0733e-30e8-4158-be16-e124d20f4b42'::uuid
    AND stock_location = 'Apo'
    AND dispatch_point = 'Centage Estate'
  ) OR (
    id = '46cef4ea-20ba-4dfd-9f22-d3b0e03fc554'::uuid
    AND product_id = 'fe243086-6608-4e72-8be0-0b8d09e9af28'::uuid
    AND stock_location = 'Zuba warehouse'
    AND dispatch_point = 'Zuba, Gwagwalada'
  );

  IF matched_count <> 2 THEN
    RAISE EXCEPTION
      'Free-shipping entitlement migration expected exactly 2 approved product/location rows; found %',
      matched_count;
  END IF;
END $$;

UPDATE public.catalogue_product_locations
SET free_shipping = true,
    updated_at = now()
WHERE (
  id = '1af609f9-ca91-423f-9dcf-7bbda74c6724'::uuid
  AND product_id = '4ca0733e-30e8-4158-be16-e124d20f4b42'::uuid
  AND stock_location = 'Apo'
  AND dispatch_point = 'Centage Estate'
) OR (
  id = '46cef4ea-20ba-4dfd-9f22-d3b0e03fc554'::uuid
  AND product_id = 'fe243086-6608-4e72-8be0-0b8d09e9af28'::uuid
  AND stock_location = 'Zuba warehouse'
  AND dispatch_point = 'Zuba, Gwagwalada'
);

COMMIT;
