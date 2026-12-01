-- Preserve quotation lineage when a staff member prepares a revised offer.
BEGIN;
ALTER TABLE crm_quotations
  ADD COLUMN parent_quotation_id uuid,
  ADD CONSTRAINT uq_crm_quotations_id_organisation UNIQUE (id, organisation_id),
  ADD CONSTRAINT fk_crm_quotations_parent_org
    FOREIGN KEY (parent_quotation_id, organisation_id)
    REFERENCES crm_quotations(id, organisation_id) ON DELETE SET NULL (parent_quotation_id);
CREATE INDEX idx_crm_quotations_parent
  ON crm_quotations (organisation_id, parent_quotation_id)
  WHERE parent_quotation_id IS NOT NULL;
COMMIT;
