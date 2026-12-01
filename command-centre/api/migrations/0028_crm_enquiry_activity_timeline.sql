-- Link CRM activities directly to enquiries for a complete customer interaction timeline.
BEGIN;

ALTER TABLE crm_activities
  ADD COLUMN enquiry_id uuid REFERENCES enquiries(id) ON DELETE CASCADE;

CREATE INDEX idx_crm_activities_enquiry_timeline
  ON crm_activities (organisation_id, enquiry_id, created_at DESC)
  WHERE enquiry_id IS NOT NULL;

COMMIT;
