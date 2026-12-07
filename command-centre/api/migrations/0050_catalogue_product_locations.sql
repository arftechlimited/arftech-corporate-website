-- Multiple verified dispatch locations and location-level inventory for Unique Store.
-- Existing product-level stock remains intact for legacy catalogue records.
BEGIN;

CREATE TABLE IF NOT EXISTS public.catalogue_product_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  state text NOT NULL CHECK (length(trim(state)) BETWEEN 2 AND 100),
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 1 AND 100),
  stock_location text NOT NULL CHECK (length(trim(stock_location)) BETWEEN 2 AND 180),
  dispatch_point text NOT NULL CHECK (length(trim(dispatch_point)) BETWEEN 2 AND 180),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0),
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, id)
);

CREATE INDEX IF NOT EXISTS catalogue_product_locations_product_active_idx
  ON public.catalogue_product_locations(product_id, state, is_active)
  WHERE is_active = true;

ALTER TABLE public.catalogue_checkout_stock_reservations
  ADD COLUMN IF NOT EXISTS location_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.catalogue_checkout_stock_reservations'::regclass
      AND conname = 'catalogue_checkout_stock_reservations_location_fk'
  ) THEN
    ALTER TABLE public.catalogue_checkout_stock_reservations
      ADD CONSTRAINT catalogue_checkout_stock_reservations_location_fk
      FOREIGN KEY (product_id, location_id)
      REFERENCES public.catalogue_product_locations(product_id, id)
      ON DELETE RESTRICT;
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS catalogue_checkout_stock_reservations_location_expiry_idx
  ON public.catalogue_checkout_stock_reservations(location_id, expires_at)
  WHERE status = 'reserved' AND location_id IS NOT NULL;

COMMENT ON TABLE public.catalogue_product_locations IS
  'Verified ARFTECH product dispatch locations with independent NGN pricing and stock.';
COMMENT ON COLUMN public.catalogue_checkout_stock_reservations.location_id IS
  'Dispatch location whose stock was reserved; null only for legacy reservations.';

COMMIT;
