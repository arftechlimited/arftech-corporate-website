-- Record explicit override removals in the append-only history.
BEGIN;
ALTER TABLE airtime_data_markup_override_history
  ADD COLUMN action text NOT NULL DEFAULT 'saved'
  CHECK (action IN ('saved','deleted'));
COMMIT;
