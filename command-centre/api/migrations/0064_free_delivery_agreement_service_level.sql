ALTER TABLE public.store_delivery_agreements
  DROP CONSTRAINT IF EXISTS store_delivery_agreements_service_level_check;

ALTER TABLE public.store_delivery_agreements
  ADD CONSTRAINT store_delivery_agreements_service_level_check
  CHECK (service_level = ANY (ARRAY['fast'::text, 'normal'::text, 'free'::text]));

ALTER TABLE public.store_delivery_agreements
  DROP CONSTRAINT IF EXISTS store_delivery_agreements_rate_per_unit_kobo_check;

ALTER TABLE public.store_delivery_agreements
  ADD CONSTRAINT store_delivery_agreements_rate_per_unit_kobo_check
  CHECK (
    rate_per_unit_kobo >= 0
    AND rate_per_unit_kobo <= 100000000
    AND (
      (service_level = 'free' AND rate_per_unit_kobo = 0 AND fixed_fee_kobo = 0)
      OR (service_level IN ('fast', 'normal') AND rate_per_unit_kobo > 0)
    )
  );
