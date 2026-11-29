-- ARFTECH Command Centre operational data layer.
-- Review and apply only in a controlled, backed-up database environment.
-- This migration creates tenant-scoped operational tables. It does not provision a database.
-- Existing projects receive a nullable organisation_id so existing records can be mapped
-- explicitly before a later migration makes tenant ownership mandatory.

BEGIN;

CREATE TABLE organisations (
  id uuid PRIMARY KEY,
  legal_name text NOT NULL,
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organisation_memberships (
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES platform_users(id) ON DELETE RESTRICT,
  membership_status text NOT NULL DEFAULT 'active'
    CHECK (membership_status IN ('invited', 'active', 'suspended')),
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organisation_id, user_id)
);

ALTER TABLE projects
  ADD COLUMN organisation_id uuid REFERENCES organisations(id) ON DELETE RESTRICT;

-- Supports composite foreign keys that prevent cross-organisation project references.
ALTER TABLE projects
  ADD CONSTRAINT uq_projects_id_organisation UNIQUE (id, organisation_id);

-- Tenant membership foreign keys prevent assigning records to users outside the organisation.
ALTER TABLE projects
  ADD CONSTRAINT fk_projects_owner_membership
  FOREIGN KEY (organisation_id, owner_user_id)
  REFERENCES organisation_memberships(organisation_id, user_id);

CREATE TABLE tasks (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  project_id uuid,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assignee_user_id uuid REFERENCES platform_users(id) ON DELETE RESTRICT,
  created_by_user_id uuid NOT NULL REFERENCES platform_users(id) ON DELETE RESTRICT,
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'done' AND completed_at IS NOT NULL) OR status <> 'done'),
  CONSTRAINT fk_tasks_creator_membership
    FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_tasks_assignee_membership
    FOREIGN KEY (organisation_id, assignee_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_tasks_project_same_organisation
    FOREIGN KEY (project_id, organisation_id)
    REFERENCES projects(id, organisation_id) ON DELETE RESTRICT
);

CREATE TABLE enquiries (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text REFERENCES divisions(id) ON DELETE RESTRICT,
  reference_code text NOT NULL,
  contact_name text NOT NULL,
  contact_email text,
  contact_phone text,
  subject text NOT NULL,
  source text,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'qualified', 'proposal', 'won', 'lost', 'closed')),
  owner_user_id uuid REFERENCES platform_users(id) ON DELETE RESTRICT,
  next_action_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, reference_code),
  CONSTRAINT fk_enquiries_owner_membership
    FOREIGN KEY (organisation_id, owner_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE TABLE approvals (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  requested_by_user_id uuid NOT NULL REFERENCES platform_users(id) ON DELETE RESTRICT,
  assigned_to_user_id uuid REFERENCES platform_users(id) ON DELETE RESTRICT,
  approval_type text NOT NULL,
  resource_type text NOT NULL,
  resource_id text NOT NULL,
  summary text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decision_note text,
  decided_by_user_id uuid REFERENCES platform_users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_approvals_requester_membership
    FOREIGN KEY (organisation_id, requested_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_approvals_assignee_membership
    FOREIGN KEY (organisation_id, assigned_to_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_approvals_decider_membership
    FOREIGN KEY (organisation_id, decided_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CHECK (
    (status IN ('approved', 'rejected') AND decided_by_user_id IS NOT NULL AND decided_at IS NOT NULL)
    OR status NOT IN ('approved', 'rejected')
  )
);

ALTER TABLE audit_events
  ADD COLUMN organisation_id uuid REFERENCES organisations(id) ON DELETE RESTRICT;

ALTER TABLE audit_events
  ADD CONSTRAINT fk_audit_actor_membership
  FOREIGN KEY (organisation_id, actor_user_id)
  REFERENCES organisation_memberships(organisation_id, user_id);

CREATE INDEX idx_memberships_user_status
  ON organisation_memberships (user_id, membership_status);
CREATE INDEX idx_tasks_org_status_due
  ON tasks (organisation_id, status, due_at);
CREATE INDEX idx_tasks_org_division
  ON tasks (organisation_id, division_id, status);
CREATE INDEX idx_tasks_assignee
  ON tasks (organisation_id, assignee_user_id, status);
CREATE INDEX idx_enquiries_org_pipeline
  ON enquiries (organisation_id, status, updated_at DESC);
CREATE INDEX idx_approvals_org_queue
  ON approvals (organisation_id, status, created_at DESC);
CREATE INDEX idx_approvals_assignee_queue
  ON approvals (organisation_id, assigned_to_user_id, status);
CREATE INDEX idx_audit_events_org_time
  ON audit_events (organisation_id, occurred_at DESC);

COMMENT ON COLUMN projects.organisation_id IS
  'Nullable only during controlled migration from the pre-tenant foundation. Backfill and enforce NOT NULL before production.';
COMMENT ON TABLE organisation_memberships IS
  'Tenant membership is separate from global identity; application authorization must verify active membership for every request.';
COMMENT ON TABLE approvals IS
  'Approval resource references are application-validated; decisions must be recorded with an audit event in the same transaction.';

COMMIT;
