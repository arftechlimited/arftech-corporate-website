-- Extend the existing stock reservation ledger for secure guest checkout.
-- Existing customer-owned reservations remain unchanged.
BEGIN;

ALTER TABLE catalogue_stock_reservations
  ALTER COLUMN customer_id DROP NOT NULL,
  ADD COLUMN guest_token_hash char(64);

ALTER TABLE catalogue_stock_reservations
  ADD CONSTRAINT catalogue_stock_reservations_owner_check
  CHECK (
    (customer_id IS NOT NULL AND guest_token_hash IS NULL)
    OR (customer_id IS NULL AND guest_token_hash IS NOT NULL
        AND guest_token_hash ~ '^[0-9a-f]{64}$')
  );

DROP INDEX IF EXISTS catalogue_stock_reservations_customer_key_key;
CREATE UNIQUE INDEX catalogue_stock_reservations_customer_key_key
  ON catalogue_stock_reservations (customer_id, checkout_idempotency_key)
  WHERE customer_id IS NOT NULL;

CREATE UNIQUE INDEX catalogue_stock_reservations_guest_key_key
  ON catalogue_stock_reservations (guest_token_hash, checkout_idempotency_key)
  WHERE guest_token_hash IS NOT NULL;

-- One order can reserve more than one product; prevent duplicate reservations
-- for the same product within an order without blocking other order lines.
ALTER TABLE catalogue_stock_reservations
  DROP CONSTRAINT IF EXISTS catalogue_stock_reservations_order_reference_key;
CREATE UNIQUE INDEX catalogue_stock_reservations_order_product_key
  ON catalogue_stock_reservations (order_reference, product_id);

COMMENT ON COLUMN catalogue_stock_reservations.guest_token_hash IS
  'SHA-256 hash of a high-entropy guest checkout capability; never store the raw capability.';

COMMIT;
