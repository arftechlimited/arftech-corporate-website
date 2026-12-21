-- Correct the legacy state-pair uniqueness constraint left behind by migration 0065.
-- Migration 0051 generated this exact constraint name; 0065 attempted to drop
-- a different name, leaving it in place and blocking multiple LGA-specific rates.
-- The LGA-aware expression index created by 0065 remains the canonical uniqueness rule.
BEGIN;

ALTER TABLE public.store_delivery_state_rates
  DROP CONSTRAINT IF EXISTS store_delivery_state_rates_dispatch_state_destination_state_key;

-- Approved FCT local delivery floor: ₦2,700 from the active Gwagwalada dispatch
-- origin to all six FCT Area Councils. Checkout reservation snapshots currently
-- use the location city as dispatch_lga, which is Gwagwalada for the supported
-- Zuba dispatch locations. No free-shipping product is charged by this table.
INSERT INTO public.store_delivery_state_rates
  (dispatch_state, destination_state, dispatch_lga, destination_lga, service_level,
   amount_kobo, eta_label, eta_evidence, eta_verified, is_active, updated_at)
VALUES
  ('FCT', 'FCT', 'Gwagwalada', 'Abaji', 'normal', 270000, NULL, NULL, false, true, now()),
  ('FCT', 'FCT', 'Gwagwalada', 'Abuja Municipal', 'normal', 270000, NULL, NULL, false, true, now()),
  ('FCT', 'FCT', 'Gwagwalada', 'Bwari', 'normal', 270000, NULL, NULL, false, true, now()),
  ('FCT', 'FCT', 'Gwagwalada', 'Gwagwalada', 'normal', 270000, NULL, NULL, false, true, now()),
  ('FCT', 'FCT', 'Gwagwalada', 'Kuje', 'normal', 270000, NULL, NULL, false, true, now()),
  ('FCT', 'FCT', 'Gwagwalada', 'Kwali', 'normal', 270000, NULL, NULL, false, true, now())
ON CONFLICT (lower(trim(dispatch_state)), lower(trim(destination_state)),
             coalesce(lower(trim(dispatch_lga)), ''), coalesce(lower(trim(destination_lga)), ''), service_level)
DO UPDATE SET amount_kobo = EXCLUDED.amount_kobo,
              is_active = true,
              updated_at = now();

COMMIT;
