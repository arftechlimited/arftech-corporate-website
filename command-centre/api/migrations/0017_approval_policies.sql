-- Configurable tenant-scoped approval authority and escalation windows.
BEGIN;
CREATE TABLE approval_policies (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
 approval_type text NOT NULL CHECK (approval_type ~ '^[A-Za-z0-9 _-]{2,80}$'),
 approver_roles text[] NOT NULL CHECK (cardinality(approver_roles) BETWEEN 1 AND 4 AND approver_roles <@ ARRAY['super_admin','executive','finance','division_lead']::text[]),
 escalation_hours integer NOT NULL CHECK (escalation_hours BETWEEN 1 AND 720),
 active boolean NOT NULL DEFAULT true,
 created_by_user_id uuid NOT NULL,
 updated_by_user_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id, approval_type),
 FOREIGN KEY (organisation_id, created_by_user_id) REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id, updated_by_user_id) REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX idx_approval_policies_org_active ON approval_policies(organisation_id,active,approval_type);
COMMENT ON TABLE approval_policies IS 'Organisation-specific approval category authority and escalation-window configuration.';
COMMIT;
