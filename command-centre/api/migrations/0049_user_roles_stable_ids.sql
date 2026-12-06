-- Upgrade existing user role rows to stable IDs and nullable global scope.
-- Preserve the original foundation migration checksum for databases where it was applied.
ALTER TABLE user_roles DROP CONSTRAINT user_roles_pkey;
ALTER TABLE user_roles ALTER COLUMN division_id DROP NOT NULL;
ALTER TABLE user_roles ADD COLUMN id uuid;
UPDATE user_roles SET id = gen_random_uuid() WHERE id IS NULL;
ALTER TABLE user_roles ALTER COLUMN id SET NOT NULL;
ALTER TABLE user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);

CREATE UNIQUE INDEX uq_user_roles_global ON user_roles (user_id, role)
  WHERE division_id IS NULL;
CREATE UNIQUE INDEX uq_user_roles_division ON user_roles (user_id, role, division_id)
  WHERE division_id IS NOT NULL;
