-- Immutable, tenant-scoped approval event history.
BEGIN;
ALTER TABLE approvals ADD CONSTRAINT uq_approvals_id_organisation UNIQUE (id, organisation_id);
CREATE TABLE approval_history (
 id uuid PRIMARY KEY, organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
 approval_id uuid NOT NULL, event_type text NOT NULL CHECK (event_type IN ('submitted','approved','rejected','cancelled')),
 actor_user_id uuid REFERENCES platform_users(id) ON DELETE RESTRICT, note text,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT fk_approval_history_approval_tenant FOREIGN KEY (approval_id,organisation_id) REFERENCES approvals(id,organisation_id) ON DELETE RESTRICT,
 CONSTRAINT fk_approval_history_actor_membership FOREIGN KEY (organisation_id,actor_user_id) REFERENCES organisation_memberships(organisation_id,user_id),
 CHECK (note IS NULL OR length(note) BETWEEN 3 AND 2000)
);
CREATE INDEX idx_approval_history_timeline ON approval_history(organisation_id,approval_id,created_at,id);
COMMENT ON TABLE approval_history IS 'Append-only record of approval submissions and decisions. Application routes provide read-only access.';
COMMIT;
