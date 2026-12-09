-- Permit a zero-naira delivery quote only when the server has verified free-shipping eligibility.
-- Existing paid quotes remain unchanged.
BEGIN;

ALTER TABLE public.store_guest_orders
  DROP CONSTRAINT IF EXISTS store_guest_orders_delivery_quote_amount_kobo_check;

ALTER TABLE public.store_guest_orders
  ADD CONSTRAINT store_guest_orders_delivery_quote_amount_kobo_check
  CHECK (delivery_quote_amount_kobo IS NULL OR delivery_quote_amount_kobo >= 0);

COMMIT;
