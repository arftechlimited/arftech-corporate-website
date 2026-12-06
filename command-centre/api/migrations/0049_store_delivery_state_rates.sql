-- Operations-managed Normal delivery rates by dispatch and destination state.
BEGIN;

CREATE TABLE IF NOT EXISTS public.store_delivery_state_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_state text NOT NULL CHECK (length(trim(dispatch_state)) BETWEEN 2 AND 100),
  destination_state text NOT NULL CHECK (length(trim(destination_state)) BETWEEN 2 AND 100),
  service_level text NOT NULL DEFAULT 'normal' CHECK (service_level = 'normal'),
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0 AND amount_kobo <= 100000000),
  eta_label text,
  eta_verified boolean NOT NULL DEFAULT false,
  eta_evidence text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (eta_verified = false AND eta_label IS NULL AND eta_evidence IS NULL)
    OR
    (eta_verified = true AND length(trim(eta_label)) BETWEEN 2 AND 120
      AND length(trim(eta_evidence)) BETWEEN 8 AND 300)
  ),
  UNIQUE (dispatch_state, destination_state, service_level)
);

CREATE INDEX IF NOT EXISTS store_delivery_state_rates_active_idx
  ON public.store_delivery_state_rates(dispatch_state, destination_state)
  WHERE is_active = true;

COMMENT ON TABLE public.store_delivery_state_rates IS
  'Operations-managed Normal delivery prices; no rate is assumed when a state pair is not configured.';

COMMIT;
