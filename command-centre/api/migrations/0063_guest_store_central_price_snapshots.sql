-- Attach immutable central price versions to newly created guest Store order lines.
-- Existing order rows remain valid and are not rewritten.
BEGIN;

ALTER TABLE public.store_guest_order_items
  ADD COLUMN price_version_id uuid
    REFERENCES public.central_pricing_price_versions(id) ON DELETE RESTRICT,
  ADD COLUMN price_snapshot_id uuid
    REFERENCES public.central_pricing_transaction_snapshots(id) ON DELETE RESTRICT;

ALTER TABLE public.store_guest_order_items
  ADD CONSTRAINT store_guest_order_items_price_snapshot_pair_check
  CHECK (
    (price_version_id IS NULL AND price_snapshot_id IS NULL)
    OR (price_version_id IS NOT NULL AND price_snapshot_id IS NOT NULL)
  );

CREATE INDEX store_guest_order_items_price_version_idx
  ON public.store_guest_order_items(price_version_id)
  WHERE price_version_id IS NOT NULL;

COMMIT;
