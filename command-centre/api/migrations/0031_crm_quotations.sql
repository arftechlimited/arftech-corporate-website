-- Quotation records linked to CRM enquiries. No payment or checkout data is stored here.
BEGIN;

DO $migration$
BEGIN
  -- Some existing production databases already have this exact unique
  -- constraint from an earlier schema rollout that was not recorded as 0031.
  -- Keep fresh installs equivalent while allowing those databases to continue.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.enquiries'::regclass
      AND conname = 'uq_enquiries_id_organisation'
      AND contype = 'u'
  ) THEN
    ALTER TABLE enquiries
      ADD CONSTRAINT uq_enquiries_id_organisation UNIQUE (id, organisation_id);
  END IF;
END
$migration$;

CREATE TABLE crm_quotations (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  enquiry_id uuid NOT NULL,
  quote_number varchar(48) NOT NULL,
  customer_name varchar(160) NOT NULL,
  customer_email varchar(254) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'NGN',
  items jsonb NOT NULL,
  subtotal numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  discount_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  delivery_fee numeric(14,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0),
  notes text,
  valid_until date,
  status varchar(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_approval','approved','sent','accepted','rejected','expired','cancelled')),
  created_by_user_id uuid NOT NULL,
  approved_by_user_id uuid,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_quotations_number_unique UNIQUE (organisation_id, quote_number),
  CONSTRAINT crm_quotations_items_array CHECK (CASE WHEN jsonb_typeof(items) = 'array' THEN jsonb_array_length(items) BETWEEN 1 AND 50 ELSE false END),
  CONSTRAINT crm_quotations_total_valid CHECK (total_amount = subtotal - discount_amount + delivery_fee + tax_amount),
  CONSTRAINT crm_quotations_discount_within_subtotal CHECK (discount_amount <= subtotal),
  CONSTRAINT fk_crm_quotations_enquiry_org FOREIGN KEY (enquiry_id, organisation_id)
    REFERENCES enquiries(id, organisation_id) ON DELETE CASCADE,
  CONSTRAINT fk_crm_quotations_creator_membership FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_crm_quotations_approver_membership FOREIGN KEY (organisation_id, approved_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE INDEX idx_crm_quotations_enquiry
  ON crm_quotations (organisation_id, enquiry_id, created_at DESC);

CREATE INDEX idx_crm_quotations_status
  ON crm_quotations (organisation_id, status, updated_at DESC);

COMMIT;
