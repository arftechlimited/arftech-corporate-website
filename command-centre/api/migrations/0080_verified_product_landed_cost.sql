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

-- Enforce verified landed cost whenever an active bulk tier or selling floor is changed.
CREATE OR REPLACE FUNCTION public.validate_catalogue_product_price_tier()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_floor numeric(14,2);
  v_retail numeric(14,2);
  v_minimum integer;
  v_maximum integer;
  v_landed_cost numeric(14,2);
BEGIN
  SELECT p.minimum_selling_price,p.price,p.customer_minimum_order,p.customer_maximum_order,
         c.total_landed_cost
    INTO v_floor,v_retail,v_minimum,v_maximum,v_landed_cost
  FROM public.catalogue_products p
  LEFT JOIN public.catalogue_product_cost_profiles c ON c.product_id=p.id
  WHERE p.id=NEW.product_id FOR UPDATE OF p;
  IF NOT FOUND OR v_retail IS NULL THEN RAISE EXCEPTION 'product_price_policy_unavailable' USING ERRCODE='23514'; END IF;
  IF NEW.minimum_quantity<v_minimum OR (v_maximum IS NOT NULL AND (NEW.maximum_quantity IS NULL OR NEW.maximum_quantity>v_maximum)) THEN
    RAISE EXCEPTION 'price_tier_outside_product_order_limits' USING ERRCODE='23514';
  END IF;
  IF NEW.unit_price>v_retail OR (v_floor IS NOT NULL AND NEW.unit_price<v_floor) OR
     (v_landed_cost IS NOT NULL AND NEW.unit_price<v_landed_cost) THEN
    RAISE EXCEPTION 'price_tier_below_verified_landed_cost_or_floor' USING ERRCODE='23514';
  END IF;
  IF NEW.maximum_quantity IS NULL AND v_maximum IS NOT NULL THEN
    RAISE EXCEPTION 'bounded_product_requires_bounded_price_tier' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.catalogue_product_price_tiers t
    WHERE t.product_id=NEW.product_id AND t.is_active=true
      AND (TG_OP='INSERT' OR t.id IS DISTINCT FROM NEW.id)
      AND int4range(t.minimum_quantity,COALESCE(t.maximum_quantity,100000000),'[]')
          && int4range(NEW.minimum_quantity,COALESCE(NEW.maximum_quantity,100000000),'[]')) THEN
    RAISE EXCEPTION 'overlapping_product_price_tiers' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_catalogue_product_pricing_floor()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_landed_cost numeric(14,2);
BEGIN
  SELECT total_landed_cost INTO v_landed_cost
  FROM public.catalogue_product_cost_profiles WHERE product_id=NEW.id;
  IF v_landed_cost IS NOT NULL AND NEW.minimum_selling_price IS NOT NULL
     AND NEW.minimum_selling_price<v_landed_cost THEN
    RAISE EXCEPTION 'minimum_selling_price_below_verified_landed_cost' USING ERRCODE='23514';
  END IF;
  IF NEW.minimum_selling_price IS DISTINCT FROM OLD.minimum_selling_price OR NEW.price IS DISTINCT FROM OLD.price OR
     NEW.customer_minimum_order IS DISTINCT FROM OLD.customer_minimum_order OR NEW.customer_maximum_order IS DISTINCT FROM OLD.customer_maximum_order THEN
    IF NEW.minimum_selling_price IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.catalogue_product_price_tiers t WHERE t.product_id=NEW.id AND t.is_active=true
       AND (t.unit_price<NEW.minimum_selling_price OR t.unit_price>NEW.price OR
            t.minimum_quantity<NEW.customer_minimum_order OR
            (NEW.customer_maximum_order IS NOT NULL AND (t.maximum_quantity IS NULL OR t.maximum_quantity>NEW.customer_maximum_order)))) THEN
      RAISE EXCEPTION 'existing_price_tier_violates_product_pricing_policy' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_catalogue_product_cost_profile()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_floor numeric(14,2);
  v_total_landed_cost numeric(14,2);
BEGIN
  -- Generated columns are not populated yet in BEFORE triggers; calculate from NEW inputs.
  v_total_landed_cost := NEW.supplier_unit_cost + NEW.inbound_freight_per_unit
    + NEW.import_charges_per_unit + NEW.other_landed_cost_per_unit;
  SELECT minimum_selling_price INTO v_floor FROM public.catalogue_products WHERE id=NEW.product_id FOR UPDATE;
  IF v_floor IS NOT NULL AND v_floor<v_total_landed_cost THEN
    RAISE EXCEPTION 'minimum_selling_price_below_verified_landed_cost' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.catalogue_product_price_tiers t
    WHERE t.product_id=NEW.product_id AND t.is_active=true AND t.unit_price<v_total_landed_cost) THEN
    RAISE EXCEPTION 'landed_cost_exceeds_active_bulk_price' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS catalogue_product_cost_profile_validate ON public.catalogue_product_cost_profiles;
CREATE TRIGGER catalogue_product_cost_profile_validate
  BEFORE INSERT OR UPDATE ON public.catalogue_product_cost_profiles
  FOR EACH ROW EXECUTE FUNCTION public.validate_catalogue_product_cost_profile();

COMMIT;
