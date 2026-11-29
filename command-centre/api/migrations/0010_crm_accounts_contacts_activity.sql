-- ARFTECH Command Centre: CRM account, contact and activity master records.
-- The tenant's own organisations table remains separate from external CRM accounts.
-- Normalized contact keys are indexed for duplicate detection; duplicates are not silently blocked.
BEGIN;

CREATE TABLE crm_accounts (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text REFERENCES divisions(id) ON DELETE RESTRICT,
  account_type text NOT NULL DEFAULT 'company'
    CHECK (account_type IN ('company','government','nonprofit','individual','other')),
  legal_name text NOT NULL CHECK (length(trim(legal_name)) BETWEEN 2 AND 200),
  display_name text,
  website text,
  industry text,
  status text NOT NULL DEFAULT 'prospect'
    CHECK (status IN ('prospect','active','customer','inactive','archived')),
  source text,
  owner_user_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organisation_id),
  CONSTRAINT fk_crm_accounts_owner_membership
    FOREIGN KEY (organisation_id, owner_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE TABLE crm_contacts (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  account_id uuid,
  first_name text NOT NULL CHECK (length(trim(first_name)) BETWEEN 1 AND 100),
  last_name text,
  job_title text,
  email text,
  email_normalized text GENERATED ALWAYS AS (NULLIF(lower(trim(email)), '')) STORED,
  phone text,
  phone_normalized text GENERATED ALWAYS AS (NULLIF(regexp_replace(phone, '[^0-9+]', '', 'g'), '')) STORED,
  is_primary boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  owner_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organisation_id),
  CONSTRAINT fk_crm_contacts_account
    FOREIGN KEY (account_id, organisation_id)
    REFERENCES crm_accounts(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_crm_contacts_owner_membership
    FOREIGN KEY (organisation_id, owner_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE TABLE crm_activities (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text REFERENCES divisions(id) ON DELETE RESTRICT,
  account_id uuid,
  contact_id uuid,
  activity_type text NOT NULL
    CHECK (activity_type IN ('call','email','meeting','note','task','status_change')),
  subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 2 AND 200),
  description text,
  outcome text,
  due_at timestamptz,
  completed_at timestamptz,
  owner_user_id uuid,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (account_id IS NOT NULL OR contact_id IS NOT NULL),
  CHECK (completed_at IS NULL OR completed_at >= created_at),
  CONSTRAINT fk_crm_activities_account
    FOREIGN KEY (account_id, organisation_id)
    REFERENCES crm_accounts(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_crm_activities_contact
    FOREIGN KEY (contact_id, organisation_id)
    REFERENCES crm_contacts(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_crm_activities_owner_membership
    FOREIGN KEY (organisation_id, owner_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_crm_activities_creator_membership
    FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE INDEX idx_crm_accounts_org_name
  ON crm_accounts(organisation_id, lower(trim(legal_name)));
CREATE INDEX idx_crm_accounts_org_division_status
  ON crm_accounts(organisation_id, division_id, status, updated_at DESC);
CREATE INDEX idx_crm_contacts_org_email
  ON crm_contacts(organisation_id, email_normalized) WHERE email_normalized IS NOT NULL;
CREATE INDEX idx_crm_contacts_org_phone
  ON crm_contacts(organisation_id, phone_normalized) WHERE phone_normalized IS NOT NULL;
CREATE INDEX idx_crm_contacts_account
  ON crm_contacts(organisation_id, account_id, is_primary DESC, last_name, first_name);
CREATE INDEX idx_crm_activities_account_timeline
  ON crm_activities(organisation_id, account_id, created_at DESC);
CREATE INDEX idx_crm_activities_contact_timeline
  ON crm_activities(organisation_id, contact_id, created_at DESC);
CREATE INDEX idx_crm_activities_owner_due
  ON crm_activities(organisation_id, owner_user_id, due_at)
  WHERE completed_at IS NULL;

COMMENT ON TABLE crm_accounts IS
  'External customer/prospect account records; distinct from internal tenant organisations.';
COMMENT ON COLUMN crm_contacts.email_normalized IS
  'Generated normalized lookup key used to identify possible duplicates; intentionally not unique.';
COMMENT ON COLUMN crm_contacts.phone_normalized IS
  'Generated normalized lookup key used to identify possible duplicates; intentionally not unique.';
COMMENT ON TABLE crm_activities IS
  'Tenant-scoped account/contact timeline; content is business data and must not be copied into audit metadata.';

COMMIT;
