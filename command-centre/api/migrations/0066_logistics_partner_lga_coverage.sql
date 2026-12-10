-- Store optional state-qualified LGA coverage for each logistics partner.
BEGIN;
ALTER TABLE public.store_logistics_partners
  ADD COLUMN IF NOT EXISTS service_lgas text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.store_logistics_partners.service_lgas IS
  'Optional state-qualified service LGAs stored as State|LGA; empty means partner coverage is recorded at state level only.';
COMMIT;
