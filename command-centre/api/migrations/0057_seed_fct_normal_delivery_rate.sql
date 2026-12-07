-- Seed the explicitly approved ARFTECH Normal delivery fee for FCT-to-FCT.
-- ₦3,000 = 300,000 kobo. No Fast rate or other destination is implied.
BEGIN;

INSERT INTO public.store_delivery_state_rates
  (dispatch_state, destination_state, service_level, amount_kobo,
   eta_label, eta_verified, eta_evidence, is_active)
VALUES
  ('FCT', 'FCT', 'normal', 300000, NULL, false, NULL, true)
ON CONFLICT (dispatch_state, destination_state, service_level)
DO UPDATE SET
  amount_kobo = EXCLUDED.amount_kobo,
  eta_label = NULL,
  eta_verified = false,
  eta_evidence = NULL,
  is_active = true,
  updated_at = now();

COMMIT;
