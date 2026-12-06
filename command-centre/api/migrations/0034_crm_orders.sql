-- Operational orders created from customer-accepted quotations. No payment processing is included.
BEGIN;

CREATE TABLE crm_orders (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  quotation_id uuid NOT NULL,
  enquiry_id uuid NOT NULL,
  order_number varchar(48) NOT NULL,
  customer_name varchar(160) NOT NULL,
  customer_email varchar(254) NOT NULL,
  currency char(3) NOT NULL,
  items jsonb NOT NULL,
  subtotal numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  discount_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  delivery_fee numeric(14,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0),
  notes text,
  status varchar(24) NOT NULL DEFAULT 'pending_confirmation'
    CHECK (status IN ('pending_confirmation','confirmed','processing','fulfilled','cancelled')),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_orders_number_unique UNIQUE (organisation_id, order_number),
  CONSTRAINT crm_orders_quote_unique UNIQUE (organisation_id, quotation_id),
  CONSTRAINT crm_orders_id_organisation_unique UNIQUE (id, organisation_id),
  CONSTRAINT crm_orders_items_array CHECK (CASE WHEN jsonb_typeof(items)='array' THEN jsonb_array_length(items) BETWEEN 1 AND 50 ELSE false END),
  CONSTRAINT crm_orders_total_valid CHECK (total_amount = subtotal - discount_amount + delivery_fee + tax_amount),
  CONSTRAINT crm_orders_discount_within_subtotal CHECK (discount_amount <= subtotal),
  CONSTRAINT fk_crm_orders_quote_org FOREIGN KEY (quotation_id,organisation_id)
    REFERENCES crm_quotations(id,organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_crm_orders_enquiry_org FOREIGN KEY (enquiry_id,organisation_id)
    REFERENCES enquiries(id,organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_crm_orders_creator_membership FOREIGN KEY (organisation_id,created_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id)
);

CREATE INDEX idx_crm_orders_status ON crm_orders(organisation_id,status,created_at DESC);
CREATE INDEX idx_crm_orders_enquiry ON crm_orders(organisation_id,enquiry_id,created_at DESC);

COMMIT;
