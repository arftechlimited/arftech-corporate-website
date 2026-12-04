-- Persist private stock holds created by the customer checkout service.
-- customer_id belongs to the separate customer-platform database, so it is intentionally
-- stored as an opaque UUID and is not a cross-database foreign key.
BEGIN;

CREATE TABLE catalogue_stock_reservations (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  order_reference text NOT NULL CHECK (length(trim(order_reference)) BETWEEN 8 AND 128),
  checkout_idempotency_key text NOT NULL
    CHECK (length(trim(checkout_idempotency_key)) BETWEEN 8 AND 128),
  quantity integer NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'committed', 'released', 'expired')),
  expires_at timestamptz NOT NULL,
  committed_at timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT fk_catalogue_stock_reservations_product
    FOREIGN KEY (product_id, organisation_id)
    REFERENCES catalogue_products(id, organisation_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_catalogue_stock_reservations_customer_idempotency
    UNIQUE (customer_id, checkout_idempotency_key),
  CONSTRAINT ck_catalogue_stock_reservations_expiry
    CHECK (expires_at > created_at),
  CONSTRAINT ck_catalogue_stock_reservations_terminal_timestamps
    CHECK (
      (status = 'committed' AND committed_at IS NOT NULL AND released_at IS NULL)
      OR (status IN ('released', 'expired') AND released_at IS NOT NULL AND committed_at IS NULL)
      OR (status = 'reserved' AND committed_at IS NULL AND released_at IS NULL)
    )
);

CREATE INDEX idx_catalogue_stock_reservations_expiry
  ON catalogue_stock_reservations (expires_at, id)
  WHERE status = 'reserved';

CREATE INDEX idx_catalogue_stock_reservations_order
  ON catalogue_stock_reservations (customer_id, order_reference);

CREATE INDEX idx_catalogue_stock_reservations_product_status
  ON catalogue_stock_reservations (product_id, status, created_at DESC);

COMMENT ON TABLE catalogue_stock_reservations IS
  'Private, time-limited stock holds for customer checkout. A hold decrements catalogue stock; release or expiry restores it exactly once, while commit finalizes the decrement.';
COMMENT ON COLUMN catalogue_stock_reservations.customer_id IS
  'Customer-platform UUID. The customer database is separate from the Command Centre database, so no cross-database foreign key is possible.';
COMMENT ON COLUMN catalogue_stock_reservations.unit_price IS
  'Server-side NGN unit-price snapshot captured when stock is reserved.';

COMMIT;
