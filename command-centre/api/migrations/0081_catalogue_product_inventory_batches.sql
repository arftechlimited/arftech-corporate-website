-- Batch-level product traceability for ARFTECH Store inventory.
-- This is an additive foundation only: it does not change available stock,
-- stock reservations, checkout allocation, pricing, delivery, wallet or payments.
BEGIN;

CREATE TABLE IF NOT EXISTS public.catalogue_product_inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL
    REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  location_id uuid,
  batch_code text NOT NULL
    CHECK (length(btrim(batch_code)) BETWEEN 1 AND 120),
  manufacturing_date date,
  expiry_date date,
  received_quantity integer NOT NULL
    CHECK (received_quantity > 0 AND received_quantity <= 100000000),
  remaining_quantity integer NOT NULL
    CHECK (remaining_quantity >= 0 AND remaining_quantity <= received_quantity),
  quality_status text NOT NULL DEFAULT 'active'
    CHECK (quality_status IN ('active', 'quarantined', 'withdrawn')),
  supplier_reference text
    CHECK (supplier_reference IS NULL OR length(btrim(supplier_reference)) <= 240),
  reference_note text
    CHECK (reference_note IS NULL OR length(btrim(reference_note)) <= 1000),
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by_user_id uuid NOT NULL
    REFERENCES public.platform_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalogue_product_inventory_batches_date_order
    CHECK (manufacturing_date IS NULL OR expiry_date IS NULL OR expiry_date >= manufacturing_date),
  CONSTRAINT catalogue_product_inventory_batches_location_fk
    FOREIGN KEY (product_id, location_id)
    REFERENCES public.catalogue_product_locations(product_id, id)
    ON DELETE RESTRICT
);

-- Null location_id is reserved for legacy/non-location stock. Separate indexes
-- prevent duplicate batch codes both with and without a dispatch location.
CREATE UNIQUE INDEX IF NOT EXISTS catalogue_product_inventory_batches_location_code_uq
  ON public.catalogue_product_inventory_batches(product_id, location_id, lower(batch_code))
  WHERE location_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS catalogue_product_inventory_batches_legacy_code_uq
  ON public.catalogue_product_inventory_batches(product_id, lower(batch_code))
  WHERE location_id IS NULL;

CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batches_product_expiry_idx
  ON public.catalogue_product_inventory_batches(product_id, expiry_date)
  WHERE quality_status = 'active' AND remaining_quantity > 0;

CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batches_location_expiry_idx
  ON public.catalogue_product_inventory_batches(location_id, expiry_date)
  WHERE quality_status = 'active' AND remaining_quantity > 0;

CREATE TABLE IF NOT EXISTS public.catalogue_product_inventory_batch_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL
    REFERENCES public.catalogue_product_inventory_batches(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL
    REFERENCES public.catalogue_products(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL
    REFERENCES public.platform_users(id) ON DELETE RESTRICT,
  action text NOT NULL
    CHECK (action IN ('batch_received', 'batch_updated', 'batch_quarantined', 'batch_released', 'batch_withdrawn')),
  before_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_value jsonb NOT NULL,
  reason text NOT NULL
    CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batch_audit_batch_created_idx
  ON public.catalogue_product_inventory_batch_audit(batch_id, created_at DESC);

COMMENT ON TABLE public.catalogue_product_inventory_batches IS
  'ARFTECH product batch traceability. Expiry is evaluated from the actual batch; no stock allocation is performed by this table alone.';
COMMENT ON COLUMN public.catalogue_product_inventory_batches.location_id IS
  'Dispatch location holding this batch; nullable only for legacy/non-location stock.';
COMMENT ON COLUMN public.catalogue_product_inventory_batches.remaining_quantity IS
  'Recorded batch quantity remaining. Checkout stock remains separately controlled until batch allocation is explicitly integrated.';
COMMENT ON COLUMN public.catalogue_product_inventory_batches.expiry_date IS
  'Manufacturer/supplier batch expiry date; null means not supplied or not applicable, never inferred.';

COMMIT;
