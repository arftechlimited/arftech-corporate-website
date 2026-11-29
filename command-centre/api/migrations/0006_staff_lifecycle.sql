-- ARFTECH employee onboarding and offboarding workflow.
-- This stores operational checklist state only; no identity credentials or sensitive documents.
BEGIN;

CREATE TABLE staff_lifecycle_cases (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  staff_profile_id uuid NOT NULL,
  lifecycle_type text NOT NULL CHECK (lifecycle_type IN ('onboarding', 'offboarding')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  target_date date,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT fk_lifecycle_staff_tenant FOREIGN KEY (staff_profile_id, organisation_id)
    REFERENCES staff_profiles(id, organisation_id),
  CONSTRAINT fk_lifecycle_creator_tenant FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT uq_staff_lifecycle_type UNIQUE (organisation_id, staff_profile_id, lifecycle_type),
  CHECK ((status = 'completed' AND completed_at IS NOT NULL) OR status <> 'completed')
);

ALTER TABLE staff_lifecycle_cases
  ADD CONSTRAINT uq_lifecycle_case_id_tenant UNIQUE (id, organisation_id);

CREATE TABLE staff_lifecycle_tasks (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  case_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  category text NOT NULL CHECK (category IN ('administration', 'it_access', 'equipment', 'handover', 'induction', 'compliance')),
  status text NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  assigned_to_user_id uuid,
  due_date date,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT fk_lifecycle_task_case_tenant FOREIGN KEY (case_id, organisation_id)
    REFERENCES staff_lifecycle_cases(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_lifecycle_task_assignee_tenant FOREIGN KEY (organisation_id, assigned_to_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_lifecycle_task_creator_tenant FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CHECK ((status = 'done' AND completed_at IS NOT NULL) OR status <> 'done')
);

CREATE INDEX idx_lifecycle_cases_org_status ON staff_lifecycle_cases(organisation_id, status, target_date);
CREATE INDEX idx_lifecycle_tasks_case_status ON staff_lifecycle_tasks(organisation_id, case_id, status, due_date);

CREATE FUNCTION sync_staff_lifecycle_case_status()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  remaining_count integer;
BEGIN
  SELECT count(*) INTO remaining_count
  FROM staff_lifecycle_tasks
  WHERE organisation_id = NEW.organisation_id AND case_id = NEW.case_id
    AND status NOT IN ('done', 'cancelled');
  IF remaining_count = 0 THEN
    UPDATE staff_lifecycle_cases SET status = 'completed',
      completed_at = COALESCE(completed_at, now())
    WHERE id = NEW.case_id AND organisation_id = NEW.organisation_id
      AND status <> 'cancelled';
  ELSE
    UPDATE staff_lifecycle_cases SET status = 'in_progress', completed_at = NULL
    WHERE id = NEW.case_id AND organisation_id = NEW.organisation_id
      AND status IN ('open', 'in_progress');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_staff_lifecycle_case_status
AFTER INSERT OR UPDATE OF status ON staff_lifecycle_tasks
FOR EACH ROW EXECUTE FUNCTION sync_staff_lifecycle_case_status();

COMMENT ON TABLE staff_lifecycle_cases IS
  'Operational onboarding/offboarding case metadata; not an identity-provider account state.';
COMMENT ON TABLE staff_lifecycle_tasks IS
  'Checklist tasks for onboarding/offboarding; never store passwords or sensitive identity documents.';

COMMIT;
