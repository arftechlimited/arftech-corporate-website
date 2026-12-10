-- Add optional LGA-specific delivery coverage while preserving existing state-wide records.
BEGIN;
ALTER TABLE public.store_delivery_state_rates
  ADD COLUMN IF NOT EXISTS dispatch_lga text,
  ADD COLUMN IF NOT EXISTS destination_lga text;
ALTER TABLE public.store_delivery_state_rates
  DROP CONSTRAINT IF EXISTS store_delivery_state_rates_dispatch_state_destination_state_service_level_key;
CREATE UNIQUE INDEX IF NOT EXISTS store_delivery_state_rates_route_level_unique
  ON public.store_delivery_state_rates
  (lower(trim(dispatch_state)), lower(trim(destination_state)),
   coalesce(lower(trim(dispatch_lga)), ''), coalesce(lower(trim(destination_lga)), ''), service_level);
CREATE INDEX IF NOT EXISTS store_delivery_state_rates_lga_match_idx
  ON public.store_delivery_state_rates
  (lower(trim(dispatch_state)), lower(trim(destination_state)),
   lower(trim(dispatch_lga)), lower(trim(destination_lga)))
  WHERE is_active = true;

ALTER TABLE public.store_delivery_agreements
  ADD COLUMN IF NOT EXISTS dispatch_lga text,
  ADD COLUMN IF NOT EXISTS destination_lga text;
CREATE INDEX IF NOT EXISTS store_delivery_agreements_lga_match_idx
  ON public.store_delivery_agreements
  (customer_reference, lower(trim(dispatch_state)), lower(trim(destination_state)),
   lower(trim(dispatch_lga)), lower(trim(destination_lga)), service_level, valid_from, valid_until)
  WHERE status='approved' AND is_active=true;

COMMENT ON COLUMN public.store_delivery_state_rates.dispatch_lga IS
  'Optional dispatch Local Government Area; NULL means state-wide coverage.';
COMMENT ON COLUMN public.store_delivery_state_rates.destination_lga IS
  'Optional destination Local Government Area; NULL means state-wide coverage.';
COMMENT ON COLUMN public.store_delivery_agreements.dispatch_lga IS
  'Optional dispatch Local Government Area; NULL means state-wide agreement coverage.';
COMMENT ON COLUMN public.store_delivery_agreements.destination_lga IS
  'Optional destination Local Government Area; NULL means state-wide agreement coverage.';
COMMIT;
