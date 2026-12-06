-- Atomic, auditable stock holds for Unique Store checkout.
-- A reservation decrements available stock immediately; release/expiry restores it once.
BEGIN;

CREATE TABLE IF NOT EXISTS public.catalogue_checkout_stock_reservations (
  id uuid PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  order_reference uuid NOT NULL,
  idempotency_key char(64) NOT NULL,
  customer_id text,
  guest_token_hash char(64),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0),
  product_name text NOT NULL,
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved','committed','released','expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((customer_id IS NOT NULL AND guest_token_hash IS NULL)
      OR (customer_id IS NULL AND guest_token_hash IS NOT NULL
          AND guest_token_hash ~ '^[0-9a-f]{64}$')),
  UNIQUE (product_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS catalogue_checkout_stock_reservations_expiry_idx
  ON public.catalogue_checkout_stock_reservations(product_id, expires_at)
  WHERE status='reserved';

CREATE INDEX IF NOT EXISTS catalogue_checkout_stock_reservations_order_idx
  ON public.catalogue_checkout_stock_reservations(order_reference, status);

COMMIT;
