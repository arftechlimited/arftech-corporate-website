-- Dedicated monotonic sequence for signed ID Finder tariff snapshots.
-- This migration creates no grants and does not alter existing pricing or service rows.
BEGIN;

CREATE TABLE IF NOT EXISTS idfinder_tariff_snapshot_sequence (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  last_sequence bigint NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO idfinder_tariff_snapshot_sequence (singleton, last_sequence)
VALUES (true, 0)
ON CONFLICT (singleton) DO NOTHING;

COMMENT ON TABLE idfinder_tariff_snapshot_sequence IS
  'Transactional monotonic sequence allocator for signed ID Finder tariff snapshots only.';

COMMIT;
