-- ARFTECH Command Centre: authoritative Store inventory reservations.
-- Draft only. Apply only after coordinated customer-API rollout and backup review.
BEGIN;

CREATE TABLE store_inventory_reservations (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved','consumed','released','expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_store_inventory_reservation_product
    FOREIGN KEY (product_id, organisation_id)
    REFERENCES catalogue_products(id, organisation_id) ON DELETE RESTRICT,
  UNIQUE (order_id, product_id)
);

CREATE INDEX idx_store_inventory_reservations_active_product
  ON store_inventory_reservations (organisation_id, product_id, expires_at)
  WHERE status = 'reserved';

CREATE INDEX idx_store_inventory_reservations_order
  ON store_inventory_reservations (order_id, status);

CREATE TABLE store_inventory_reservation_events (
  id uuid PRIMARY KEY,
  reservation_id uuid NOT NULL REFERENCES store_inventory_reservations(id) ON DELETE RESTRICT,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL,
  product_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('reserved','consumed','released')),
  quantity integer NOT NULL CHECK (quantity > 0),
  source text NOT NULL DEFAULT 'arftech-platform-api',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_store_inventory_reservation_events_order
  ON store_inventory_reservation_events (order_id, created_at);

COMMIT;
