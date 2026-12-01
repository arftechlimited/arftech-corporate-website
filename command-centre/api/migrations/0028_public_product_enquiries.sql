-- Storefront product enquiries: public submissions are stored separately from staff-authored CRM activity.
BEGIN;

ALTER TABLE enquiries
  ADD COLUMN IF NOT EXISTS urgency text NOT NULL DEFAULT 'normal'
    CHECK (urgency IN ('urgent','normal')),
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'discussion'
    CHECK (purpose IN ('booking','discussion','demo','advice')),
  ADD COLUMN IF NOT EXISTS catalogue_product_id uuid
    REFERENCES catalogue_products(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_enquiries_org_website_created
  ON enquiries (organisation_id, created_at DESC)
  WHERE source = 'website_product_catalogue';

COMMIT;
