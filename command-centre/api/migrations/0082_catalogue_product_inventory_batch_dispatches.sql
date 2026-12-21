-- Audited batch allocations linked to paid Store dispatch confirmations.
-- This is an allocation/audit record only; stock_quantity remains authoritative.
BEGIN;

ALTER TABLE public.catalogue_product_inventory_batch_audit
  DROP CONSTRAINT IF EXISTS catalogue_product_inventory_batch_audit_action_check;
ALTER TABLE public.catalogue_product_inventory_batch_audit
  ADD CONSTRAINT catalogue_product_inventory_batch_audit_action_check
  CHECK (action IN ('registered','verified','quarantined','rejected','allocated'));

CREATE TABLE IF NOT EXISTS public.catalogue_product_inventory_batch_dispatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 16 AND 100),
  payload_sha256 char(64) NOT NULL,
  platform_dispatch_id uuid,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','committed','failed')),
  dispatched_by text NOT NULL CHECK (length(trim(dispatched_by)) BETWEEN 1 AND 200),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 8 AND 500),
  failure_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS catalogue_product_inventory_batch_dispatches_order_uidx
  ON public.catalogue_product_inventory_batch_dispatches(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS catalogue_product_inventory_batch_dispatches_idempotency_uidx
  ON public.catalogue_product_inventory_batch_dispatches(idempotency_key);
CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batch_dispatches_status_idx
  ON public.catalogue_product_inventory_batch_dispatches(status, updated_at);

CREATE TABLE IF NOT EXISTS public.catalogue_product_inventory_batch_dispatch_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id uuid NOT NULL REFERENCES public.catalogue_product_inventory_batch_dispatches(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.catalogue_product_inventory_batches(id) ON DELETE RESTRICT,
  order_item_id uuid NOT NULL,
  product_id uuid NOT NULL,
  location_id uuid NOT NULL,
  lot_number text NOT NULL,
  manufactured_on date,
  expires_on date,
  quantity integer NOT NULL CHECK (quantity > 0),
  batch_snapshot jsonb NOT NULL CHECK (jsonb_typeof(batch_snapshot) = 'object'),
  CONSTRAINT catalogue_product_inventory_batch_dispatch_allocations_dates_check
    CHECK (manufactured_on IS NULL OR expires_on IS NULL OR expires_on >= manufactured_on),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS catalogue_product_inventory_batch_dispatch_allocations_unique
  ON public.catalogue_product_inventory_batch_dispatch_allocations(dispatch_id, order_item_id, batch_id);
CREATE INDEX IF NOT EXISTS catalogue_product_inventory_batch_dispatch_allocations_batch_idx
  ON public.catalogue_product_inventory_batch_dispatch_allocations(batch_id, dispatch_id);

COMMENT ON TABLE public.catalogue_product_inventory_batch_dispatches IS
  'Idempotent orchestration state for dispatch confirmation in the separate customer platform database.';
COMMENT ON TABLE public.catalogue_product_inventory_batch_dispatch_allocations IS
  'Immutable batch-to-order-item allocation evidence; not a stock ledger and never decrements location stock.';

COMMIT;
