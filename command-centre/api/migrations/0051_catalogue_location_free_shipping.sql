-- Trusted free-shipping eligibility belongs to the verified dispatch location.
-- Existing locations default to paid delivery; no existing catalogue or stock values change.
BEGIN;

ALTER TABLE public.catalogue_product_locations
  ADD COLUMN IF NOT EXISTS free_shipping boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.catalogue_product_locations.free_shipping IS
  'ARFTECH-controlled delivery entitlement for this product at this dispatch location; never customer supplied.';

COMMIT;
