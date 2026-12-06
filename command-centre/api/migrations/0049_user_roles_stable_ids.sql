-- Upgrade legacy user role rows to stable IDs and nullable global scope.
-- Safe for both historical foundation schemas: the applied 0001 may already
-- contain the stable ID and partial indexes, or may have the older composite key.
DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'user_roles'
      AND column_name = 'id'
  ) THEN
    ALTER TABLE user_roles DROP CONSTRAINT user_roles_pkey;
    ALTER TABLE user_roles ADD COLUMN id uuid;
    UPDATE user_roles SET id = gen_random_uuid() WHERE id IS NULL;
    ALTER TABLE user_roles ALTER COLUMN id SET NOT NULL;
    ALTER TABLE user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);
  END IF;

  ALTER TABLE user_roles ALTER COLUMN division_id DROP NOT NULL;
END
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_roles_global
  ON user_roles (user_id, role)
  WHERE division_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_roles_division
  ON user_roles (user_id, role, division_id)
  WHERE division_id IS NOT NULL;
