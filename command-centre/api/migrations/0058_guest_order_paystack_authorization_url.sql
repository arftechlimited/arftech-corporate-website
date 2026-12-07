-- Persist the Paystack authorization URL so initialization retries are safe.
BEGIN;

ALTER TABLE public.store_guest_orders
  ADD COLUMN IF NOT EXISTS paystack_authorization_url text;

ALTER TABLE public.store_guest_orders
  ADD CONSTRAINT store_guest_orders_paystack_authorization_url_check
  CHECK (
    paystack_authorization_url IS NULL
    OR paystack_authorization_url ~ '^https://checkout[.]paystack[.]com/'
  );

COMMIT;
