-- Preserve provider-verified Paystack charges that cannot safely settle stock.
-- This migration only expands the schema; it does not change existing orders or payments.
BEGIN;

ALTER TABLE public.store_guest_orders
  DROP CONSTRAINT IF EXISTS store_guest_orders_status_check;

ALTER TABLE public.store_guest_orders
  ADD CONSTRAINT store_guest_orders_status_check
  CHECK (status IN (
    'awaiting_delivery_quote',
    'awaiting_payment',
    'paid',
    'payment_reconciliation_required',
    'cancelled',
    'expired'
  ));

ALTER TABLE public.store_guest_order_payment_events
  DROP CONSTRAINT IF EXISTS store_guest_order_payment_events_processing_status_check;

ALTER TABLE public.store_guest_order_payment_events
  ADD CONSTRAINT store_guest_order_payment_events_processing_status_check
  CHECK (processing_status IN (
    'received',
    'processed',
    'ignored',
    'failed',
    'reconciliation_required'
  ));

ALTER TABLE public.store_guest_order_payment_events
  ADD COLUMN IF NOT EXISTS verified_amount_kobo bigint,
  ADD COLUMN IF NOT EXISTS verified_currency text,
  ADD COLUMN IF NOT EXISTS verified_customer_email text,
  ADD COLUMN IF NOT EXISTS provider_paid_at timestamptz;

ALTER TABLE public.store_guest_order_payment_events
  ADD CONSTRAINT store_guest_payment_events_verified_amount_check
  CHECK (verified_amount_kobo IS NULL OR verified_amount_kobo > 0);

ALTER TABLE public.store_guest_order_payment_events
  ADD CONSTRAINT store_guest_payment_events_verified_currency_check
  CHECK (verified_currency IS NULL OR verified_currency = 'NGN');

ALTER TABLE public.store_guest_orders
  ADD COLUMN IF NOT EXISTS payment_reconciliation_reason text,
  ADD COLUMN IF NOT EXISTS payment_reconciliation_required_at timestamptz;

ALTER TABLE public.store_guest_orders
  ADD CONSTRAINT store_guest_orders_reconciliation_reason_check
  CHECK (
    payment_reconciliation_reason IS NULL
    OR payment_reconciliation_reason IN (
      'stock_reservation_expired',
      'delivery_quote_expired',
      'stock_reservation_missing',
      'stock_commit_conflict'
    )
  );

ALTER TABLE public.store_guest_orders
  ADD CONSTRAINT store_guest_orders_reconciliation_state_check
  CHECK (
    (status = 'payment_reconciliation_required'
      AND payment_status = 'paid'
      AND stock_commit_status IN ('pending', 'released')
      AND payment_reconciliation_reason IS NOT NULL
      AND payment_reconciliation_required_at IS NOT NULL)
    OR
    (status <> 'payment_reconciliation_required'
      AND payment_reconciliation_reason IS NULL
      AND payment_reconciliation_required_at IS NULL)
  );

CREATE INDEX IF NOT EXISTS store_guest_orders_payment_reconciliation_idx
  ON public.store_guest_orders(payment_reconciliation_required_at DESC)
  WHERE status = 'payment_reconciliation_required';

COMMIT;
