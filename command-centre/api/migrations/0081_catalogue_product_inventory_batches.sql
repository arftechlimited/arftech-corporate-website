-- Traceable supplier lots for product inventory. Batch quantities are descriptive receipts only:
-- catalogue_product_locations.stock_quantity remains the sole checkout/reservation stock ledger.
BEGIN;

CREATE TABLE IF NOT EXISTS public.catalogue_product_inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL,
  location_id uuid NOT NULL,
  lot_number text NOT NULL CHECK (length(trim(lot_number)) BETWEEN 1 AND 120),
  supplier_name text CHECK (supplier_name IS NULL OR length(trim(supplier_name)) BETWEEN 2 AND 180),
  supplier_reference text CHECK (supplier_reference IS NULL OR length(trim(supplier_reference)) BETWEEN 1 AND 120),
  manufactured_on date,
  expires_on date,
  received_quantity integer NOT NULL CHECK (received_quantity > 0),
  status text NOT NULL DEFAULT 'pending_verification'
    CHECK (status IN ('pending_verification','verified','quarantined','rejected')),
  notes text CHECK (notes IS NULL OR length(notes) <= 1000),
  created_by text NOT NULL CHECK (length(trim(created_by)) BETWEEN 1 AND 200),
  verified_by text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalogue_product_inventory_batches_location_fk
    FOREIGN KEY (product_id, location_id)
    REFERENCES public.catalogue_product_locations(product_id, id) ON DELETE RESTRICT,
  CONSTRAINT catalogue_product_inventory_batches_dates_check
    CHECK (manufactured_on IS NULL OR expires_on IS NULL OR expires_on >= manufactured_on),
  CONSTRAINT catalogue_product_inventory_batches_verification_check
    CHECK ((status = 'verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
        OR (status <> 'verified' AND verified_by IS NULL AND verified_at IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS catalogue_product_inventory_batches_lot_unique
  ON public.catalogue_product_inventory_batches(product_id, location_id, lower(trim(lot_number)));
CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batches_product_location_idx
  ON public.catalogue_product_inventory_batches(product_id, location_id, status, expires_on);

CREATE TABLE IF NOT EXISTS public.catalogue_product_inventory_batch_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.catalogue_product_inventory_batches(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('registered','verified','quarantined','rejected')),
  before_value jsonb,
  after_value jsonb NOT NULL CHECK (jsonb_typeof(after_value) = 'object'),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 8 AND 500),
  actor text NOT NULL CHECK (length(trim(actor)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batch_audit_batch_idx
  ON public.catalogue_product_inventory_batch_audit(batch_id, created_at DESC);

COMMENT ON TABLE public.catalogue_product_inventory_batches IS
  'Supplier lot traceability and verification. received_quantity is informational and MUST NOT modify catalogue_product_locations.stock_quantity.';
COMMENT ON COLUMN public.catalogue_product_inventory_batches.received_quantity IS
  'Recorded received quantity for this lot; not a stock ledger and never decremented by checkout.';
COMMENT ON TABLE public.catalogue_product_inventory_batch_audit IS
  'Append-only audit trail for batch registration and verification decisions.';

COMMIT;
