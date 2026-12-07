-- Guest Store orders for the Cloudflare-native public checkout.
-- Orders are created unpaid; delivery must be quoted and explicitly accepted
-- before any payment provider session can be initialized.
BEGIN;

CREATE TABLE IF NOT EXISTS public.store_guest_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  guest_token_hash text NOT NULL CHECK (guest_token_hash ~ '^[0-9a-f]{64}$'),
  idempotency_key uuid NOT NULL,
  customer_full_name text NOT NULL CHECK (length(trim(customer_full_name)) BETWEEN 2 AND 120),
  customer_phone text NOT NULL CHECK (length(trim(customer_phone)) BETWEEN 7 AND 24),
  customer_email text NOT NULL CHECK (length(trim(customer_email)) BETWEEN 3 AND 254),
  delivery_address text NOT NULL CHECK (length(trim(delivery_address)) BETWEEN 5 AND 220),
  delivery_city text NOT NULL CHECK (length(trim(delivery_city)) BETWEEN 2 AND 100),
  delivery_state text NOT NULL CHECK (length(trim(delivery_state)) BETWEEN 2 AND 100),
  delivery_postcode text,
  delivery_note text,
  fulfilment_method text NOT NULL DEFAULT 'delivery' CHECK (fulfilment_method = 'delivery'),
  subtotal_kobo bigint NOT NULL CHECK (subtotal_kobo > 0),
  delivery_total_kobo bigint NOT NULL DEFAULT 0 CHECK (delivery_total_kobo >= 0),
  grand_total_kobo bigint NOT NULL DEFAULT 0 CHECK (grand_total_kobo >= 0),
  delivery_quote_status text NOT NULL DEFAULT 'pending' CHECK (delivery_quote_status IN ('pending','quoted','accepted','expired','unavailable')),
  delivery_quote_amount_kobo bigint CHECK (delivery_quote_amount_kobo IS NULL OR delivery_quote_amount_kobo > 0),
  delivery_quote_provider text,
  delivery_quote_service_level text CHECK (delivery_quote_service_level IS NULL OR delivery_quote_service_level IN ('fast','normal')),
  delivery_quote_expires_at timestamptz,
  payment_method text NOT NULL DEFAULT 'paystack' CHECK (payment_method = 'paystack'),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','processing','paid','failed','refunded')),
  paystack_reference text UNIQUE,
  paystack_access_code text,
  stock_commit_status text NOT NULL DEFAULT 'pending' CHECK (stock_commit_status IN ('pending','committed','released')),
  status text NOT NULL DEFAULT 'awaiting_delivery_quote' CHECK (status IN ('awaiting_delivery_quote','awaiting_payment','paid','cancelled','expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guest_token_hash, idempotency_key),
  CHECK (
    (delivery_quote_status = 'accepted' AND delivery_quote_amount_kobo IS NOT NULL
      AND delivery_total_kobo = delivery_quote_amount_kobo
      AND grand_total_kobo = subtotal_kobo + delivery_total_kobo)
    OR
    (delivery_quote_status <> 'accepted' AND grand_total_kobo = 0)
  )
);

CREATE TABLE IF NOT EXISTS public.store_guest_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.store_guest_orders(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  product_name text NOT NULL CHECK (length(trim(product_name)) BETWEEN 1 AND 180),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price > 0),
  line_total_kobo bigint NOT NULL CHECK (line_total_kobo > 0),
  reservation_reference uuid NOT NULL REFERENCES public.catalogue_checkout_stock_reservations(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, product_id),
  UNIQUE (reservation_reference)
);

CREATE INDEX IF NOT EXISTS store_guest_orders_status_created_idx
  ON public.store_guest_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS store_guest_orders_email_created_idx
  ON public.store_guest_orders(customer_email, created_at DESC);
CREATE INDEX IF NOT EXISTS store_guest_order_items_order_idx
  ON public.store_guest_order_items(order_id);

CREATE TABLE IF NOT EXISTS public.store_guest_order_payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.store_guest_orders(id) ON DELETE RESTRICT,
  provider_event_id text NOT NULL UNIQUE,
  paystack_reference text NOT NULL,
  event_type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received','processed','ignored','failed'))
);

CREATE INDEX IF NOT EXISTS store_guest_payment_events_order_idx
  ON public.store_guest_order_payment_events(order_id, received_at DESC);

COMMENT ON TABLE public.store_guest_orders IS
  'Public guest checkout orders; guest access is capability-based and only a SHA-256 token hash is stored.';
COMMENT ON TABLE public.store_guest_order_payment_events IS
  'Idempotency ledger for verified Paystack webhook events; never store raw webhook secrets or payloads.';

COMMIT;
