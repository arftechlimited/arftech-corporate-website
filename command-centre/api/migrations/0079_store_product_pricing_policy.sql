-- Product-level minimum/maximum ordering and automatic quantity-tier pricing.
-- Safe additive migration: no existing prices, stock, orders, or payment records are changed.
BEGIN;

ALTER TABLE public.catalogue_products
  ADD COLUMN IF NOT EXISTS customer_minimum_order integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS customer_maximum_order integer,
  ADD COLUMN IF NOT EXISTS minimum_selling_price numeric(14,2),
  ADD COLUMN IF NOT EXISTS quantity_pricing_enabled boolean NOT NULL DEFAULT false;

UPDATE public.catalogue_products
SET customer_minimum_order = CASE
      WHEN COALESCE(specifications->>'customerMinimumOrder','') ~ '^[0-9]+$'
        THEN GREATEST(1, LEAST(100000000, (LEAST(100000000::numeric, (specifications->>'customerMinimumOrder')::numeric))::integer))
      ELSE 1
    END,
    -- Existing catalogue price is the conservative initial floor. Admins must
    -- explicitly set a verified cost-aware floor before enabling discounted tiers.
    minimum_selling_price = CASE WHEN price IS NOT NULL THEN price ELSE NULL END
WHERE customer_minimum_order = 1 OR minimum_selling_price IS NULL;

ALTER TABLE public.catalogue_products
  ADD CONSTRAINT catalogue_products_customer_minimum_order_check
    CHECK (customer_minimum_order BETWEEN 1 AND 100000000),
  ADD CONSTRAINT catalogue_products_customer_maximum_order_check
    CHECK (customer_maximum_order IS NULL OR
           (customer_maximum_order >= customer_minimum_order AND customer_maximum_order <= 100000000)),
  ADD CONSTRAINT catalogue_products_minimum_selling_price_check
    CHECK (minimum_selling_price IS NULL OR
           (minimum_selling_price > 0 AND price IS NOT NULL AND minimum_selling_price <= price));

CREATE TABLE IF NOT EXISTS public.catalogue_product_price_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  minimum_quantity integer NOT NULL,
  maximum_quantity integer,
  unit_price numeric(14,2) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalogue_product_price_tiers_quantity_check
    CHECK (minimum_quantity >= 1 AND
           (maximum_quantity IS NULL OR maximum_quantity >= minimum_quantity AND maximum_quantity <= 100000000)),
  CONSTRAINT catalogue_product_price_tiers_price_check CHECK (unit_price > 0),
  CONSTRAINT catalogue_product_price_tiers_product_minimum_key UNIQUE(product_id, minimum_quantity)
);

CREATE INDEX IF NOT EXISTS catalogue_product_price_tiers_active_lookup_idx
  ON public.catalogue_product_price_tiers(product_id, minimum_quantity DESC)
  WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.catalogue_product_pricing_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  actor_user_id uuid,
  action text NOT NULL,
  before_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalogue_product_pricing_audit_action_check
    CHECK (action IN ('policy_updated','tier_created','tier_updated','tier_deactivated','tier_deleted'))
);

CREATE INDEX IF NOT EXISTS catalogue_product_pricing_audit_product_created_idx
  ON public.catalogue_product_pricing_audit(product_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.validate_catalogue_product_price_tier()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_floor numeric(14,2);
  v_retail numeric(14,2);
  v_minimum integer;
  v_maximum integer;
BEGIN
  SELECT minimum_selling_price, price, customer_minimum_order, customer_maximum_order
    INTO v_floor, v_retail, v_minimum, v_maximum
  FROM public.catalogue_products WHERE id = NEW.product_id FOR UPDATE;

  IF NOT FOUND OR v_retail IS NULL THEN
    RAISE EXCEPTION 'product_price_policy_unavailable' USING ERRCODE = '23514';
  END IF;
  IF NEW.minimum_quantity < v_minimum OR
     (v_maximum IS NOT NULL AND
      (NEW.maximum_quantity IS NULL OR NEW.maximum_quantity > v_maximum)) THEN
    RAISE EXCEPTION 'price_tier_outside_product_order_limits' USING ERRCODE = '23514';
  END IF;
  IF NEW.unit_price > v_retail OR
     (v_floor IS NOT NULL AND NEW.unit_price < v_floor) THEN
    RAISE EXCEPTION 'price_tier_outside_selling_price_floor' USING ERRCODE = '23514';
  END IF;
  IF NEW.maximum_quantity IS NULL AND v_maximum IS NOT NULL THEN
    RAISE EXCEPTION 'bounded_product_requires_bounded_price_tier' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.catalogue_product_price_tiers t
    WHERE t.product_id = NEW.product_id AND t.is_active = true
      AND (TG_OP = 'INSERT' OR t.id IS DISTINCT FROM NEW.id)
      AND int4range(t.minimum_quantity, COALESCE(t.maximum_quantity, 100000000), '[]')
          && int4range(NEW.minimum_quantity, COALESCE(NEW.maximum_quantity, 100000000), '[]')
  ) THEN
    RAISE EXCEPTION 'overlapping_product_price_tiers' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS catalogue_product_price_tier_validate ON public.catalogue_product_price_tiers;
CREATE TRIGGER catalogue_product_price_tier_validate
BEFORE INSERT OR UPDATE ON public.catalogue_product_price_tiers
FOR EACH ROW EXECUTE FUNCTION public.validate_catalogue_product_price_tier();

CREATE OR REPLACE FUNCTION public.validate_catalogue_product_pricing_floor()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.minimum_selling_price IS DISTINCT FROM OLD.minimum_selling_price OR
     NEW.price IS DISTINCT FROM OLD.price OR
     NEW.customer_minimum_order IS DISTINCT FROM OLD.customer_minimum_order OR
     NEW.customer_maximum_order IS DISTINCT FROM OLD.customer_maximum_order THEN
    IF NEW.minimum_selling_price IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.catalogue_product_price_tiers t
      WHERE t.product_id = NEW.id AND t.is_active = true
        AND (t.unit_price < NEW.minimum_selling_price OR t.unit_price > NEW.price
          OR t.minimum_quantity < NEW.customer_minimum_order
          OR (NEW.customer_maximum_order IS NOT NULL AND
              (t.maximum_quantity IS NULL OR t.maximum_quantity > NEW.customer_maximum_order)))
    ) THEN
      RAISE EXCEPTION 'existing_price_tier_violates_product_pricing_policy' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS catalogue_product_pricing_floor_validate ON public.catalogue_products;
CREATE TRIGGER catalogue_product_pricing_floor_validate
BEFORE UPDATE OF minimum_selling_price, price, customer_minimum_order, customer_maximum_order
ON public.catalogue_products
FOR EACH ROW EXECUTE FUNCTION public.validate_catalogue_product_pricing_floor();

COMMIT;
