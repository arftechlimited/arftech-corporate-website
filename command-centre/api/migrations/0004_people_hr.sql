-- ARFTECH People, HR and leave-management foundation.
-- Apply only after database provisioning, backup and migration review.
BEGIN;

CREATE TABLE staff_profiles (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  employee_code text NOT NULL,
  division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  job_title text NOT NULL,
  employment_status text NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active', 'on_leave', 'suspended', 'exited')),
  start_date date NOT NULL,
  end_date date,
  manager_user_id uuid,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, user_id),
  UNIQUE (organisation_id, employee_code),
  CONSTRAINT fk_staff_user_membership FOREIGN KEY (organisation_id, user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_staff_manager_membership FOREIGN KEY (organisation_id, manager_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_staff_creator_membership FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK ((employment_status = 'exited' AND end_date IS NOT NULL) OR employment_status <> 'exited')
);

CREATE TABLE leave_requests (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  staff_profile_id uuid NOT NULL,
  leave_type text NOT NULL CHECK (leave_type IN ('annual', 'sick', 'maternity', 'paternity', 'compassionate', 'unpaid', 'other')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  approval_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  UNIQUE (approval_id),
  CONSTRAINT fk_leave_staff_tenant FOREIGN KEY (staff_profile_id, organisation_id)
    REFERENCES staff_profiles(id, organisation_id),
  CONSTRAINT fk_leave_approval_tenant FOREIGN KEY (approval_id, organisation_id)
    REFERENCES approvals(id, organisation_id)
);

ALTER TABLE staff_profiles
  ADD CONSTRAINT uq_staff_profile_id_organisation UNIQUE (id, organisation_id);
ALTER TABLE approvals
  ADD CONSTRAINT uq_approvals_id_organisation_hr UNIQUE (id, organisation_id);

CREATE INDEX idx_staff_profiles_org_division ON staff_profiles(organisation_id, division_id, employment_status);
CREATE INDEX idx_leave_requests_org_status ON leave_requests(organisation_id, status, start_date);

CREATE FUNCTION sync_leave_request_approval()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status OR NEW.resource_type <> 'leave_request' THEN
    RETURN NEW;
  END IF;
  IF NEW.status IN ('approved', 'rejected') THEN
    UPDATE leave_requests SET status = NEW.status, updated_at = now()
      WHERE id::text = NEW.resource_id AND organisation_id = NEW.organisation_id
        AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_leave_request_approval
AFTER UPDATE OF status ON approvals
FOR EACH ROW
WHEN (OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected'))
EXECUTE FUNCTION sync_leave_request_approval();

COMMENT ON TABLE staff_profiles IS
  'Minimal employment directory linked to an existing tenant identity; excludes BVN, NIN, bank, payroll and medical records.';
COMMENT ON TABLE leave_requests IS
  'Leave reasons should contain only operational context; approval decisions synchronize status transactionally.';

COMMIT;
