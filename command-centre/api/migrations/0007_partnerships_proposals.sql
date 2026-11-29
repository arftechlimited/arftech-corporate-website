-- ARFTECH Command Centre: partnerships, opportunities and proposal versioning.
-- Apply only after migration review in a controlled, backed-up PostgreSQL environment.
BEGIN;

CREATE TABLE partners (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  name text NOT NULL,
  partner_type text NOT NULL CHECK (partner_type IN ('technology','delivery','channel','strategic','government','academic','funding','other')),
  status text NOT NULL DEFAULT 'prospect' CHECK (status IN ('prospect','active','paused','former')),
  website text, contact_name text, contact_email text, contact_phone text,
  owner_user_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organisation_id),
  CONSTRAINT fk_partners_owner_membership FOREIGN KEY (organisation_id, owner_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE TABLE partnership_opportunities (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  partner_id uuid,
  division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  reference_code text NOT NULL,
  title text NOT NULL,
  description text,
  stage text NOT NULL DEFAULT 'identified'
    CHECK (stage IN ('identified','qualified','engagement','proposal','negotiation','won','lost','on_hold')),
  estimated_value numeric(14,2),
  currency char(3),
  owner_user_id uuid,
  next_action_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, reference_code),
  UNIQUE (id, organisation_id),
  CHECK ((estimated_value IS NULL AND currency IS NULL) OR (estimated_value >= 0 AND currency ~ '^[A-Z]{3}$')),
  FOREIGN KEY (partner_id, organisation_id) REFERENCES partners(id, organisation_id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, owner_user_id) REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE TABLE proposals (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  opportunity_id uuid NOT NULL,
  reference_code text NOT NULL,
  title text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','internal_review','approved','submitted','accepted','rejected','withdrawn')),
  summary text,
  document_url text,
  submitted_at timestamptz,
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, reference_code, version),
  UNIQUE (id, organisation_id),
  FOREIGN KEY (opportunity_id, organisation_id) REFERENCES partnership_opportunities(id, organisation_id) ON DELETE RESTRICT,
  FOREIGN KEY (organisation_id, created_by_user_id) REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE INDEX idx_partners_org_status ON partners(organisation_id, status, name);
CREATE INDEX idx_opportunities_org_stage ON partnership_opportunities(organisation_id, stage, updated_at DESC);
CREATE INDEX idx_opportunities_division ON partnership_opportunities(organisation_id, division_id, stage);
CREATE INDEX idx_proposals_opportunity ON proposals(organisation_id, opportunity_id, created_at DESC);

COMMIT;
