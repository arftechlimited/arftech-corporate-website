-- Add a real numeric stock count to every catalogue product.
-- Existing quantities default to zero because physical stock has not been verified.
BEGIN;

ALTER TABLE catalogue_products
  ADD COLUMN stock_quantity integer NOT NULL DEFAULT 0
  CONSTRAINT catalogue_products_stock_quantity_nonnegative CHECK (stock_quantity >= 0);

COMMENT ON COLUMN catalogue_products.stock_quantity IS
  'Verified available units. Public availability is derived from this quantity; zero means out of stock.';

COMMIT;
