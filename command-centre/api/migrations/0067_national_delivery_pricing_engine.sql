-- ARFTECH national delivery pricing profiles and explicit destination-state classification.
-- Unclassified destinations fail closed until Operations assigns Other or Far-distance.
BEGIN;

CREATE TABLE IF NOT EXISTS public.store_delivery_pricing_profiles (
  dispatch_state text PRIMARY KEY CHECK (dispatch_state IN ('FCT','KANO','LAGOS')),
  local_fee_kobo bigint NOT NULL CHECK (local_fee_kobo > 0 AND local_fee_kobo <= 100000000),
  neighbouring_fee_kobo bigint NOT NULL CHECK (neighbouring_fee_kobo > 0 AND neighbouring_fee_kobo <= 100000000),
  other_fee_kobo bigint NOT NULL CHECK (other_fee_kobo > 0 AND other_fee_kobo <= 100000000),
  far_distance_fee_kobo bigint NOT NULL CHECK (far_distance_fee_kobo > 0 AND far_distance_fee_kobo <= 100000000),
  is_active boolean NOT NULL DEFAULT true,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_delivery_state_categories (
  dispatch_state text NOT NULL CHECK (dispatch_state IN ('FCT','KANO','LAGOS')),
  destination_state text NOT NULL CHECK (length(trim(destination_state)) BETWEEN 2 AND 100),
  category text NOT NULL CHECK (category IN ('local','neighbouring','other','far_distance','unconfigured')),
  is_active boolean NOT NULL DEFAULT true,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dispatch_state,destination_state)
);

CREATE TABLE IF NOT EXISTS public.store_delivery_pricing_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('profile','classification','lga_override')),
  dispatch_state text NOT NULL,
  destination_state text,
  before_value jsonb NOT NULL DEFAULT 'null'::jsonb,
  after_value jsonb NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 8 AND 500),
  actor text NOT NULL CHECK (length(trim(actor)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS store_delivery_state_categories_lookup_idx
  ON public.store_delivery_state_categories(dispatch_state,destination_state)
  WHERE is_active=true;
CREATE INDEX IF NOT EXISTS store_delivery_pricing_audit_recent_idx
  ON public.store_delivery_pricing_audit(created_at DESC);

INSERT INTO public.store_delivery_pricing_profiles
  (dispatch_state,local_fee_kobo,neighbouring_fee_kobo,other_fee_kobo,far_distance_fee_kobo)
VALUES
  ('FCT',270000,600000,700000,800000),
  ('KANO',200000,400000,500000,600000),
  ('LAGOS',400000,500000,700000,700000)
ON CONFLICT (dispatch_state) DO NOTHING;

WITH states(destination_state) AS (
  SELECT unnest(ARRAY[
    'ABIA','ADAMAWA','AKWA IBOM','ANAMBRA','BAUCHI','BAYELSA','BENUE','BORNO',
    'CROSS RIVER','DELTA','EBONYI','EDO','EKITI','ENUGU','GOMBE','IMO','JIGAWA',
    'KADUNA','KANO','KATSINA','KEBBI','KOGI','KWARA','LAGOS','NASARAWA','NIGER',
    'OGUN','ONDO','OSUN','OYO','PLATEAU','RIVERS','SOKOTO','TARABA','YOBE',
    'ZAMFARA','FCT'
  ]::text[])
), centres(dispatch_state) AS (
  VALUES ('FCT'),('KANO'),('LAGOS')
)
INSERT INTO public.store_delivery_state_categories
  (dispatch_state,destination_state,category)
SELECT c.dispatch_state,s.destination_state,
  CASE
    WHEN c.dispatch_state=s.destination_state THEN 'local'
    WHEN c.dispatch_state='FCT' AND s.destination_state IN ('NIGER','KADUNA','NASARAWA','KOGI') THEN 'neighbouring'
    WHEN c.dispatch_state='KANO' AND s.destination_state IN ('KATSINA','JIGAWA','BAUCHI','KADUNA') THEN 'neighbouring'
    WHEN c.dispatch_state='LAGOS' AND s.destination_state='OGUN' THEN 'neighbouring'
    ELSE 'unconfigured'
  END
FROM centres c CROSS JOIN states s
ON CONFLICT (dispatch_state,destination_state) DO NOTHING;

-- Align the six FCT local-area delivery routes with the approved ₦2,700 local fee.
UPDATE public.store_delivery_state_rates
SET amount_kobo=270000,updated_at=now()
WHERE service_level='normal' AND is_active=true
  AND lower(trim(dispatch_state)) IN ('fct','federal capital territory','abuja')
  AND lower(trim(destination_state)) IN ('fct','federal capital territory','abuja');

-- Retire two legacy FCT state/LGA prices that conflict with the approved national
-- category policy. Their records remain available for audit; the new engine uses
-- the FCT profile and explicit state classifications instead.
UPDATE public.store_delivery_state_rates
SET is_active=false,updated_at=now()
WHERE service_level='normal'
  AND lower(trim(dispatch_state)) IN ('fct','federal capital territory')
  AND lower(trim(destination_state)) IN ('kano','kaduna')
  AND amount_kobo=500000
  AND is_active=true;

COMMENT ON TABLE public.store_delivery_pricing_profiles IS
  'Operations-managed base delivery fees for Abuja/FCT, Kano and Lagos dispatch centres; amounts are NGN kobo.';
COMMENT ON TABLE public.store_delivery_state_categories IS
  'Explicit per-dispatch-centre destination classifications. Unconfigured routes must not be quoted or paid.';
COMMENT ON TABLE public.store_delivery_pricing_audit IS
  'Append-only audit of national delivery profile and destination classification changes, including actor, reason and before/after values.';

COMMIT;
