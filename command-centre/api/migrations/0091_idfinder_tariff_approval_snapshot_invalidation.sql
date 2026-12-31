-- Serialize tariff approval changes against signed snapshot publication.
-- Approval edits take the same sequence-row lock used by the publisher and
-- invalidate any previously persisted snapshot in the same transaction.
BEGIN;

CREATE OR REPLACE FUNCTION invalidate_idfinder_snapshot_before_tariff_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
BEGIN
  PERFORM 1
  FROM public.idfinder_tariff_snapshot_sequence
  WHERE singleton = true
  FOR UPDATE;

  UPDATE public.idfinder_tariff_snapshot_sequence
  SET current_tariff_hash = NULL,
      current_compact_jws = NULL,
      current_snapshot_expires_at = NULL,
      updated_at = now()
  WHERE singleton = true;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.invalidate_idfinder_snapshot_before_tariff_change() FROM PUBLIC;

DROP TRIGGER IF EXISTS idfinder_tariff_snapshot_invalidate ON public.idfinder_tariff_operations;
CREATE TRIGGER idfinder_tariff_snapshot_invalidate
  BEFORE INSERT OR UPDATE OR DELETE ON public.idfinder_tariff_operations
  FOR EACH ROW
  EXECUTE FUNCTION invalidate_idfinder_snapshot_before_tariff_change();

REVOKE ALL ON FUNCTION invalidate_idfinder_snapshot_before_tariff_change() FROM PUBLIC;

COMMENT ON FUNCTION invalidate_idfinder_snapshot_before_tariff_change() IS
  'Serializes tariff evidence changes with the publisher sequence lock and invalidates cached signed snapshots transactionally.';

COMMIT;
