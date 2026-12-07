ALTER TABLE public.catalogue_checkout_stock_reservations
  ADD COLUMN IF NOT EXISTS location_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.catalogue_checkout_stock_reservations.location_snapshot
  IS 'Immutable dispatch-location details captured when stock is reserved for customer checkout.';
