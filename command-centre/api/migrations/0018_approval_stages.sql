-- Sequential approval workflow templates and per-request stage snapshots.
BEGIN;
ALTER TABLE approvals ADD CONSTRAINT uq_approvals_id_organisation UNIQUE (id,organisation_id);
CREATE TABLE approval_policy_stages (
 id uuid PRIMARY KEY, organisation_id uuid NOT NULL, approval_type text NOT NULL,
 stage_number integer NOT NULL CHECK (stage_number BETWEEN 1 AND 8),
 approver_roles text[] NOT NULL CHECK (cardinality(approver_roles) BETWEEN 1 AND 4 AND approver_roles <@ ARRAY['super_admin','executive','finance','division_lead']::text[]),
 assigned_to_user_id uuid, UNIQUE (organisation_id,approval_type,stage_number),
 FOREIGN KEY (organisation_id,approval_type) REFERENCES approval_policies(organisation_id,approval_type) ON DELETE CASCADE,
 FOREIGN KEY (organisation_id,assigned_to_user_id) REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT
);
CREATE TABLE approval_stages (
 id uuid PRIMARY KEY, organisation_id uuid NOT NULL, approval_id uuid NOT NULL,
 stage_number integer NOT NULL CHECK (stage_number BETWEEN 1 AND 8),
 approver_roles text[] NOT NULL CHECK (cardinality(approver_roles) BETWEEN 1 AND 4 AND approver_roles <@ ARRAY['super_admin','executive','finance','division_lead']::text[]),
 assigned_to_user_id uuid, decision text CHECK (decision IN ('approved','rejected')), note text,
 decided_by_user_id uuid, decided_at timestamptz, UNIQUE (organisation_id,approval_id,stage_number),
 FOREIGN KEY (approval_id,organisation_id) REFERENCES approvals(id,organisation_id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id,assigned_to_user_id) REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id,decided_by_user_id) REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE RESTRICT,
 CHECK ((decision IS NULL AND decided_at IS NULL AND decided_by_user_id IS NULL) OR (decision IS NOT NULL AND decided_at IS NOT NULL AND decided_by_user_id IS NOT NULL))
);
CREATE INDEX idx_approval_stages_current ON approval_stages(organisation_id,approval_id,stage_number) WHERE decided_at IS NULL;
COMMIT;