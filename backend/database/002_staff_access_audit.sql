-- ARFTECH staff access registry and audit trail. Federated OIDC identities only.
BEGIN;
CREATE TABLE IF NOT EXISTS staff_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  oidc_issuer VARCHAR(500) NOT NULL,
  oidc_subject VARCHAR(255) NOT NULL,
  email VARCHAR(254) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'staff', 'viewer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (oidc_issuer, oidc_subject)
);
CREATE INDEX IF NOT EXISTS staff_users_active_role_idx ON staff_users (is_active, role);
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  event_type VARCHAR(80) NOT NULL,
  resource_type VARCHAR(48) NOT NULL,
  resource_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_events_resource_created_idx ON audit_events (resource_type, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_staff_created_idx ON audit_events (staff_user_id, created_at DESC);
COMMIT;
