-- Preserve optional customer notes submitted through the public storefront.
BEGIN;
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS customer_message text NOT NULL DEFAULT '';
COMMIT;
