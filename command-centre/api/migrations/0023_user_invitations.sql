-- Controlled, tenant-scoped onboarding invitations. No credentials or bearer tokens are stored.
BEGIN;
CREATE TABLE organisation_invitations (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  email text NOT NULL CHECK (email = lower(email)),
  identity_provider text NOT NULL,
  role_assignments jsonb NOT NULL CHECK (jsonb_typeof(role_assignments) = 'array' AND jsonb_array_length(role_assignments) BETWEEN 1 AND 20),
  invited_by_user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_user_id uuid,
  revoked_at timestamptz,
  revoked_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_invitation_inviter_membership FOREIGN KEY (organisation_id, invited_by_user_id) REFERENCES organisation_memberships(organisation_id,user_id),
  CONSTRAINT fk_invitation_acceptor_membership FOREIGN KEY (organisation_id, accepted_user_id) REFERENCES organisation_memberships(organisation_id,user_id),
  CONSTRAINT fk_invitation_revoker_membership FOREIGN KEY (organisation_id, revoked_by_user_id) REFERENCES organisation_memberships(organisation_id,user_id),
  CHECK (expires_at > created_at),
  CHECK (accepted_at IS NULL OR revoked_at IS NULL),
  CHECK ((accepted_at IS NULL) = (accepted_user_id IS NULL)),
  CHECK ((revoked_at IS NULL) = (revoked_by_user_id IS NULL))
);
CREATE INDEX idx_org_invitations_admin ON organisation_invitations(organisation_id,created_at DESC);
CREATE INDEX idx_org_invitations_pending ON organisation_invitations(organisation_id,email,identity_provider,expires_at)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
COMMENT ON TABLE organisation_invitations IS
  'Admin-issued onboarding records. No invitation secret is generated or stored; activation requires a super-admin to verify the existing IdP subject and provision the matching email.';
COMMIT;
