-- ARFTECH initial customer-enquiry and project-request schema.
-- PostgreSQL 13+. Apply through a reviewed migration; do not run against production yet.

BEGIN;

CREATE TABLE IF NOT EXISTS contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(160) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(32),
  preferred_contact_method VARCHAR(16) NOT NULL DEFAULT 'email'
    CHECK (preferred_contact_method IN ('email', 'phone')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS contacts_email_idx ON contacts (LOWER(email));

CREATE TABLE IF NOT EXISTS organisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  organisation_type VARCHAR(32) NOT NULL DEFAULT 'other'
    CHECK (organisation_type IN ('business', 'government', 'nonprofit', 'institution', 'individual', 'other')),
  website VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  category VARCHAR(24) NOT NULL
    CHECK (category IN ('general', 'services', 'partnership', 'support', 'media')),
  subject VARCHAR(180) NOT NULL,
  message TEXT NOT NULL CHECK (CHAR_LENGTH(message) BETWEEN 10 AND 10000),
  status VARCHAR(20) NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'assigned', 'in_progress', 'resolved', 'closed', 'spam')),
  source VARCHAR(40) NOT NULL DEFAULT 'corporate_website',
  consent_to_contact BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS enquiries_status_created_idx ON enquiries (status, created_at DESC);
CREATE INDEX IF NOT EXISTS enquiries_contact_created_idx ON enquiries (contact_id, created_at DESC);

CREATE TABLE IF NOT EXISTS project_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL UNIQUE REFERENCES enquiries(id) ON DELETE RESTRICT,
  service_area VARCHAR(120) NOT NULL,
  project_summary TEXT NOT NULL CHECK (CHAR_LENGTH(project_summary) BETWEEN 20 AND 12000),
  estimated_budget_range VARCHAR(80),
  target_start_date DATE,
  status VARCHAR(24) NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'reviewing', 'proposal_preparation', 'proposal_sent', 'approved', 'in_delivery', 'completed', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS project_requests_status_created_idx ON project_requests (status, created_at DESC);

CREATE TABLE IF NOT EXISTS project_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_request_id UUID NOT NULL REFERENCES project_requests(id) ON DELETE CASCADE,
  actor_type VARCHAR(16) NOT NULL
    CHECK (actor_type IN ('system', 'staff', 'client')),
  event_type VARCHAR(48) NOT NULL,
  note TEXT CHECK (note IS NULL OR CHAR_LENGTH(note) <= 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS project_activity_project_created_idx ON project_activity (project_request_id, created_at DESC);

COMMIT;

-- Security notes:
-- * No BVN, NIN, payment-card data, passwords, or identity-document fields.
-- * Keep staff authentication/roles in a separately reviewed migration.
-- * Apply retention, privacy notice, access-control, audit, and backup policies
--   before accepting real customer data.
