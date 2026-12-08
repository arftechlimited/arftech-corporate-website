-- Persist the customer's selected Local Government Area with the guest delivery address.
-- Existing guest orders remain intact; historical rows are left NULL.
BEGIN;

ALTER TABLE public.store_guest_orders
  ADD COLUMN IF NOT EXISTS delivery_lga text;

COMMENT ON COLUMN public.store_guest_orders.delivery_lga IS
  'Customer-selected Nigerian Local Government Area for delivery; captured with the order address.';

COMMIT;
