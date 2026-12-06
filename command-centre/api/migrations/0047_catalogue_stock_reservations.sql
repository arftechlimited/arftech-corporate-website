-- Reproducible baseline for the stock reservation ledger.
-- IF NOT EXISTS preserves the already-provisioned production ledger.
BEGIN;

CREATE TABLE IF NOT EXISTS catalogue_stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL,
  product_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  order_reference text NOT NULL UNIQUE,
  checkout_idempotency_key text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric NOT NULL CHECK (unit_price > 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved','committed','released','expired')),
  expires_at timestamptz NOT NULL,
  committed_at timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalogue_stock_reservations_product_fk
    FOREIGN KEY (product_id, organisation_id)
    REFERENCES catalogue_products(id, organisation_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS catalogue_stock_reservations_customer_key_key
  ON catalogue_stock_reservations (customer_id, checkout_idempotency_key);
CREATE INDEX IF NOT EXISTS catalogue_stock_reservations_active_expiry_idx
  ON catalogue_stock_reservations (status, expires_at) WHERE status='reserved';
CREATE INDEX IF NOT EXISTS catalogue_stock_reservations_product_created_idx
  ON catalogue_stock_reservations (product_id, created_at DESC);

COMMIT;
