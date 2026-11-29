-- Contract register and delivery governance. No electronic signature or legal execution is implied.
BEGIN;
CREATE TABLE commercial_contracts (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
 opportunity_id uuid,
 proposal_id uuid,
 division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
 reference_code text NOT NULL,
 counterparty_name text NOT NULL,
 title text NOT NULL,
 contract_type text NOT NULL CHECK (contract_type IN ('partnership','service','supply','implementation','memorandum','other')),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','under_review','approved_for_signature','executed','active','completed','terminated','expired')),
 effective_date date,
 expiry_date date,
 renewal_notice_days integer NOT NULL DEFAULT 30 CHECK (renewal_notice_days BETWEEN 0 AND 365),
 currency char(3),
 contract_value numeric(14,2),
 document_url text,
 owner_user_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id,reference_code),
 UNIQUE (id,organisation_id),
 CHECK (expiry_date IS NULL OR effective_date IS NULL OR expiry_date >= effective_date),
 CHECK ((contract_value IS NULL AND currency IS NULL) OR (contract_value >= 0 AND currency ~ '^[A-Z]{3}$')),
 FOREIGN KEY (opportunity_id,organisation_id) REFERENCES partnership_opportunities(id,organisation_id) ON DELETE RESTRICT,
 FOREIGN KEY (proposal_id,organisation_id) REFERENCES proposals(id,organisation_id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id,owner_user_id) REFERENCES organisation_memberships(organisation_id,user_id)
);
CREATE TABLE contract_obligations (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
 contract_id uuid NOT NULL,
 title text NOT NULL,
 description text,
 responsible_party text NOT NULL CHECK (responsible_party IN ('arftech','counterparty','joint')),
 due_date date,
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','fulfilled','waived','overdue')),
 evidence_url text,
 owner_user_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (contract_id,organisation_id) REFERENCES commercial_contracts(id,organisation_id) ON DELETE CASCADE,
 FOREIGN KEY (organisation_id,owner_user_id) REFERENCES organisation_memberships(organisation_id,user_id)
);
CREATE TABLE delivery_milestones (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
 contract_id uuid,
 opportunity_id uuid,
 division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
 reference_code text NOT NULL,
 title text NOT NULL,
 description text,
 due_date date,
 completed_at timestamptz,
 status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','blocked','completed','cancelled')),
 owner_user_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id,reference_code),
 CHECK (contract_id IS NOT NULL OR opportunity_id IS NOT NULL),
 FOREIGN KEY (contract_id,organisation_id) REFERENCES commercial_contracts(id,organisation_id) ON DELETE RESTRICT,
 FOREIGN KEY (opportunity_id,organisation_id) REFERENCES partnership_opportunities(id,organisation_id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id,owner_user_id) REFERENCES organisation_memberships(organisation_id,user_id)
);
CREATE INDEX idx_contracts_org_status_dates ON commercial_contracts(organisation_id,status,expiry_date);
CREATE INDEX idx_obligations_contract_status ON contract_obligations(organisation_id,contract_id,status,due_date);
CREATE INDEX idx_milestones_org_due ON delivery_milestones(organisation_id,status,due_date);
COMMIT;
