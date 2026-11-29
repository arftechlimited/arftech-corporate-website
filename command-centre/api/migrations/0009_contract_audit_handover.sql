-- Governance audit trail, contract-to-project handover and renewal alert indexes.
BEGIN;
ALTER TABLE projects ADD COLUMN source_contract_id uuid;
ALTER TABLE projects ADD CONSTRAINT fk_projects_source_contract
 FOREIGN KEY (source_contract_id, organisation_id)
 REFERENCES commercial_contracts(id, organisation_id) ON DELETE RESTRICT;
CREATE TABLE contract_governance_events (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
 actor_user_id uuid NOT NULL,
 contract_id uuid,
 resource_type text NOT NULL CHECK (resource_type IN ('contract','obligation','milestone','project_handover')),
 resource_id text NOT NULL,
 action text NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (organisation_id,actor_user_id) REFERENCES organisation_memberships(organisation_id,user_id),
 FOREIGN KEY (contract_id,organisation_id) REFERENCES commercial_contracts(id,organisation_id) ON DELETE RESTRICT
);
CREATE INDEX idx_contract_governance_events_org_time ON contract_governance_events(organisation_id,occurred_at DESC);
CREATE INDEX idx_contract_renewal_due ON commercial_contracts(organisation_id,expiry_date)
 WHERE status IN ('executed','active') AND expiry_date IS NOT NULL;
COMMIT;
