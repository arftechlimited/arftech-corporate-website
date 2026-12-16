-- Per-option NIN modification pricing. Reference prices are metadata only;
-- supplier costs and customer prices remain unpublished until an authorised admin action.
BEGIN;

CREATE TABLE IF NOT EXISTS nin_modification_options (
  option_code TEXT PRIMARY KEY,
  service_code TEXT NOT NULL DEFAULT 'NIN_MODIFICATION'
    CHECK (service_code = 'NIN_MODIFICATION'),
  display_name TEXT NOT NULL,
  reference_supplier_cost_kobo BIGINT NOT NULL CHECK (reference_supplier_cost_kobo > 0),
  supplier_cost_kobo BIGINT NULL CHECK (supplier_cost_kobo IS NULL OR supplier_cost_kobo > 0),
  supplier_cost_evidence TEXT NULL,
  proposed_supplier_cost_kobo BIGINT NULL CHECK (proposed_supplier_cost_kobo IS NULL OR proposed_supplier_cost_kobo > 0),
  proposed_supplier_cost_evidence TEXT NULL,
  proposed_by TEXT NULL,
  proposed_at TIMESTAMPTZ NULL,
  approved_by TEXT NULL,
  approved_at TIMESTAMPTZ NULL,
  supplier_cost_status TEXT NOT NULL DEFAULT 'not_set'
    CHECK (supplier_cost_status IN ('not_set','pending_review','published','superseded')),
  customer_price_kobo BIGINT NULL CHECK (customer_price_kobo IS NULL OR customer_price_kobo > 0),
  pricing_markup_percent NUMERIC(7,3) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT NOT NULL DEFAULT 'system:migration',
  updated_by TEXT NULL,
  CHECK (
    (supplier_cost_status = 'published' AND supplier_cost_kobo IS NOT NULL
      AND supplier_cost_evidence IS NOT NULL)
    OR supplier_cost_status <> 'published'
  ),
  CHECK ((supplier_cost_status = 'pending_review' AND proposed_supplier_cost_kobo IS NOT NULL
      AND proposed_supplier_cost_evidence IS NOT NULL AND proposed_by IS NOT NULL)
    OR supplier_cost_status <> 'pending_review')
);

CREATE TABLE IF NOT EXISTS nin_modification_option_price_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  option_code TEXT NOT NULL REFERENCES nin_modification_options(option_code),
  event_type TEXT NOT NULL CHECK (event_type IN ('supplier_cost_published','supplier_cost_superseded')),
  supplier_cost_kobo BIGINT NULL,
  customer_price_kobo BIGINT NULL,
  markup_percent NUMERIC(7,3) NULL,
  evidence_reference TEXT NULL,
  actor_subject TEXT NOT NULL,
  approval_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO nin_modification_options
  (option_code, display_name, reference_supplier_cost_kobo)
VALUES
  ('032','Correction of name',800000),
  ('033','Phone Number Update',800000),
  ('034','Gender Update',3000000),
  ('035','Date of birth update below 5 years',6000000),
  ('036','Date of birth update above 5 years',15000000),
  ('037','Change of Residence Address',800000),
  ('0141','Change of State of Origin',3500000),
  ('NIN100','Marriage Status Update',2000000),
  ('NIN1001','Change of Origin Address',2000000)
ON CONFLICT (option_code) DO NOTHING;

CREATE INDEX IF NOT EXISTS nin_modification_option_audit_option_created_idx
  ON nin_modification_option_price_audit(option_code, created_at DESC);

COMMIT;
