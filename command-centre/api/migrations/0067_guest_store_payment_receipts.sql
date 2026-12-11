-- Durable, idempotent email receipts for verified guest-store payments.
BEGIN;

ALTER TABLE public.store_guest_order_payment_events
  ADD COLUMN IF NOT EXISTS verified_requested_amount_kobo bigint,
  ADD COLUMN IF NOT EXISTS verified_fees_kobo bigint;

ALTER TABLE public.store_guest_orders
  ADD COLUMN IF NOT EXISTS paystack_amount_kobo bigint,
  ADD COLUMN IF NOT EXISTS paystack_fees_kobo bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paystack_paid_at timestamptz;

ALTER TABLE public.store_guest_orders
  ADD CONSTRAINT store_guest_orders_paystack_amount_check
    CHECK (paystack_amount_kobo IS NULL OR paystack_amount_kobo > 0),
  ADD CONSTRAINT store_guest_orders_paystack_fees_check
    CHECK (paystack_fees_kobo >= 0);

ALTER TABLE public.store_guest_order_payment_events
  ADD CONSTRAINT store_guest_payment_events_requested_amount_check
    CHECK (verified_requested_amount_kobo IS NULL OR verified_requested_amount_kobo > 0),
  ADD CONSTRAINT store_guest_payment_events_fees_check
    CHECK (verified_fees_kobo IS NULL OR verified_fees_kobo >= 0);

CREATE TABLE IF NOT EXISTS public.store_guest_order_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.store_guest_orders(id) ON DELETE RESTRICT,
  paystack_reference text NOT NULL UNIQUE,
  recipient_email text NOT NULL CHECK (length(trim(recipient_email)) BETWEEN 3 AND 254),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  provider_message_id text,
  last_error_code text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS store_guest_order_receipts_pending_idx
  ON public.store_guest_order_receipts(next_attempt_at, created_at)
  WHERE status IN ('pending','failed');

COMMENT ON TABLE public.store_guest_order_receipts IS
  'Durable idempotent receipt delivery outbox. Rows are created only after server-side Paystack verification.';

COMMIT;
