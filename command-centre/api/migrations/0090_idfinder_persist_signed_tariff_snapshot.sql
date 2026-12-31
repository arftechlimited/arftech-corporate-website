-- Persist the currently published signed ID Finder snapshot so repeated
-- platform polls are stable and do not consume a new sequence each time.
BEGIN;

ALTER TABLE idfinder_tariff_snapshot_sequence
  ADD COLUMN IF NOT EXISTS current_tariff_hash char(64),
  ADD COLUMN IF NOT EXISTS current_compact_jws text,
  ADD COLUMN IF NOT EXISTS current_snapshot_expires_at timestamptz;

ALTER TABLE idfinder_tariff_snapshot_sequence
  DROP CONSTRAINT IF EXISTS idfinder_snapshot_current_state_complete;

ALTER TABLE idfinder_tariff_snapshot_sequence
  ADD CONSTRAINT idfinder_snapshot_current_state_complete CHECK (
    (current_tariff_hash IS NULL AND current_compact_jws IS NULL AND current_snapshot_expires_at IS NULL)
    OR
    (current_tariff_hash ~ '^[a-fA-F0-9]{64}$' AND current_compact_jws IS NOT NULL
     AND length(current_compact_jws) > 100 AND current_snapshot_expires_at IS NOT NULL)
  );

COMMENT ON COLUMN idfinder_tariff_snapshot_sequence.current_compact_jws IS
  'Latest signed ID Finder tariff snapshot; only the dedicated publisher runtime should read or update this value.';

COMMIT;
