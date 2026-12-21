-- Verified per-unit landed cost records for ARFTECH product pricing controls.
-- Internal financial data only; no public catalogue fields or checkout/payment paths are changed.
BEGIN;
CREATE TABLE IF NOT EXISTS public.catalogue_product_cost_profiles (
  product_id uuid PRIMARY KEY REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  supplier_unit_cost numeric(14,2) NOT NULL CHECK (supplier_unit_cost >= 0),
  inbound_freight_per_unit numeric(14,2) NOT NULL DEFAULT 0 CHECK (inbound_freight_per_unit >= 0),
  import_charges_per_unit numeric(14,2) NOT NULL DEFAULT 0 CHECK (import_charges_per_unit >= 0),
  other_landed_cost_per_unit numeric(14,2) NOT NULL DEFAULT 0 CHECK (other_landed_cost_per_unit >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  total_landed_cost numeric(14,2) GENERATED ALWAYS AS
    (supplier_unit_cost + inbound_freight_per_unit + import_charges_per_unit + other_landed_cost_per_unit) STORED,
  reference_note text NOT NULL CHECK (length(btrim(reference_note)) BETWEEN 3 AND 500),
  verified_by_user_id uuid NOT NULL REFERENCES public.platform_users(id) ON DELETE RESTRICT,
  verified_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.catalogue_product_cost_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES public.platform_users(id) ON DELETE RESTRICT,
  before_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_value jsonb NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalogue_product_cost_audit_product_created_idx
  ON public.catalogue_product_cost_audit(product_id, created_at DESC);
COMMIT;
