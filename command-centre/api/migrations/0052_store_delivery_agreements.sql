-- Negotiated, approval-controlled bulk delivery agreements.
BEGIN;
CREATE TABLE IF NOT EXISTS public.store_delivery_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_code text NOT NULL UNIQUE CHECK (length(trim(agreement_code)) BETWEEN 3 AND 80),
  customer_reference text NOT NULL CHECK (length(trim(customer_reference)) BETWEEN 2 AND 160),
  customer_name text NOT NULL CHECK (length(trim(customer_name)) BETWEEN 2 AND 160),
  dispatch_state text NOT NULL CHECK (length(trim(dispatch_state)) BETWEEN 2 AND 80),
  destination_state text NOT NULL CHECK (length(trim(destination_state)) BETWEEN 2 AND 80),
  service_level text NOT NULL CHECK (service_level IN ('fast','normal')),
  minimum_units integer NOT NULL CHECK (minimum_units >= 1 AND minimum_units <= 1000000),
  maximum_units integer CHECK (maximum_units IS NULL OR maximum_units >= minimum_units),
  rate_per_unit_kobo bigint NOT NULL CHECK (rate_per_unit_kobo > 0 AND rate_per_unit_kobo <= 100000000),
  fixed_fee_kobo bigint NOT NULL DEFAULT 0 CHECK (fixed_fee_kobo >= 0 AND fixed_fee_kobo <= 100000000),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  valid_from date NOT NULL,
  valid_until date NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval','approved','suspended','rejected','expired')),
  is_active boolean NOT NULL DEFAULT false,
  notes text,
  created_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until >= valid_from),
  CHECK ((status='approved' AND is_active=true AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
      OR (status<>'approved' AND is_active=false))
);
CREATE INDEX IF NOT EXISTS store_delivery_agreements_match_idx
  ON public.store_delivery_agreements(customer_reference, dispatch_state, destination_state, service_level, valid_from, valid_until)
  WHERE status='approved' AND is_active=true;
COMMENT ON TABLE public.store_delivery_agreements IS
  'Negotiated bulk delivery rates; only approved, in-date, exact-customer and exact-route agreements may be quoted.';
COMMIT;
