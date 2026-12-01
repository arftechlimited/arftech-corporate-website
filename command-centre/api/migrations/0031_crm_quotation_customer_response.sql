-- Store a customer's response as separately attributed CRM metadata.
-- This records responses received by staff; it does not expose a public response link.
BEGIN;
ALTER TABLE crm_quotations
  ADD COLUMN customer_response_status varchar(24),
  ADD COLUMN customer_response_note varchar(2000),
  ADD COLUMN customer_responded_at timestamptz,
  ADD CONSTRAINT crm_quotations_customer_response_check
    CHECK (customer_response_status IS NULL OR customer_response_status IN ('accepted','declined','revision_requested')),
  ADD CONSTRAINT crm_quotations_customer_response_timestamp_check
    CHECK ((customer_response_status IS NULL AND customer_responded_at IS NULL)
      OR (customer_response_status IS NOT NULL AND customer_responded_at IS NOT NULL));
COMMIT;
