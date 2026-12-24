-- Product-specific delivery offers per dispatch location.
-- Existing locations receive no new paid/free promises until explicitly configured.
BEGIN;
ALTER TABLE public.catalogue_product_locations
  ADD COLUMN IF NOT EXISTS delivery_offers jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='catalogue_product_locations_delivery_offers_array_check'
  ) THEN
    ALTER TABLE public.catalogue_product_locations
      ADD CONSTRAINT catalogue_product_locations_delivery_offers_array_check
      CHECK (jsonb_typeof(delivery_offers)='array');
  END IF;
END $$;
INSERT INTO public.schema_migrations (name, applied_at)
VALUES ('0086_product_location_delivery_offers.sql', now())
ON CONFLICT (name) DO NOTHING;
COMMIT;
