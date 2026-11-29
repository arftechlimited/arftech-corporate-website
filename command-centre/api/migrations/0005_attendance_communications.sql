-- ARFTECH attendance and internal communications foundation.
-- No GPS, device fingerprint, biometric or background tracking is collected.
-- Apply only after database provisioning, backup and migration review.
BEGIN;

CREATE TABLE attendance_records (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  staff_profile_id uuid NOT NULL,
  work_date date NOT NULL DEFAULT CURRENT_DATE,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_out_at timestamptz,
  status text NOT NULL DEFAULT 'present'
    CHECK (status IN ('present', 'late', 'half_day')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_attendance_staff_tenant FOREIGN KEY (staff_profile_id, organisation_id)
    REFERENCES staff_profiles(id, organisation_id),
  CONSTRAINT uq_attendance_staff_work_date UNIQUE (staff_profile_id, work_date),
  CHECK (clock_out_at IS NULL OR clock_out_at >= clock_in_at)
);

CREATE INDEX idx_attendance_org_date ON attendance_records(organisation_id, work_date DESC);
CREATE INDEX idx_attendance_staff_date ON attendance_records(staff_profile_id, work_date DESC);

CREATE TABLE internal_announcements (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text REFERENCES divisions(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  published_by_user_id uuid NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_announcement_publisher_tenant FOREIGN KEY (organisation_id, published_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CHECK (expires_at IS NULL OR expires_at > published_at)
);

CREATE INDEX idx_announcements_org_published
  ON internal_announcements(organisation_id, published_at DESC);
CREATE INDEX idx_announcements_division_published
  ON internal_announcements(organisation_id, division_id, published_at DESC);

COMMENT ON TABLE attendance_records IS
  'Voluntary employee clock-in/out events; no GPS, biometric or continuous location tracking.';
COMMENT ON TABLE internal_announcements IS
  'Internal organisation-wide or division-scoped messages with optional expiry.';

COMMIT;
