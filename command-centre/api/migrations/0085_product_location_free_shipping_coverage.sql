-- Product- and dispatch-location-specific free-delivery coverage.
-- Legacy free-shipping flags intentionally receive scope=none: they must be
-- configured by an administrator before the public Store can promise free delivery.
-- explicitly configured before checkout can promise free delivery.
BEGIN;
ALTER TABLE public.catalogue_product_locations
  ADD COLUMN IF NOT EXISTS free_shipping_country text NOT NULL DEFAULT 'Nigeria',
  ADD COLUMN IF NOT EXISTS free_shipping_scope text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS free_shipping_states text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS free_shipping_lgas jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalogue_product_locations_free_shipping_scope_check') THEN
    ALTER TABLE public.catalogue_product_locations
      ADD CONSTRAINT catalogue_product_locations_free_shipping_scope_check
      CHECK (free_shipping_scope IN ('none','country','states','lgas'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalogue_product_locations_free_shipping_lgas_object_check') THEN
    ALTER TABLE public.catalogue_product_locations
      ADD CONSTRAINT catalogue_product_locations_free_shipping_lgas_object_check
      CHECK (jsonb_typeof(free_shipping_lgas)='object');
  END IF;
END $$;
COMMENT ON COLUMN public.catalogue_product_locations.free_shipping_scope IS
  'Explicit free-delivery coverage: none, entire country, selected states, or selected LGAs. Legacy flags default to none until configured.';
COMMIT;
