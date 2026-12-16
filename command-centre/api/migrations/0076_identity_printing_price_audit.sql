-- Append-only audit trail for NIN/BVN printing customer-price proposals.
CREATE TABLE IF NOT EXISTS identity_printing_price_audit (
  id uuid PRIMARY KEY,
  proposal_id uuid NOT NULL REFERENCES identity_printing_price_proposals(id),
  service_code text NOT NULL CHECK (service_code IN ('NIN_SLIP','BVN_SLIP')),
  event_type text NOT NULL CHECK (event_type IN ('proposal_submitted','proposal_approved','proposal_rejected')),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  actor_subject text NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT identity_printing_audit_reason_required CHECK (
    (event_type='proposal_submitted' AND reason IS NULL)
    OR (event_type IN ('proposal_approved','proposal_rejected') AND length(trim(reason)) >= 10)
  )
);
CREATE INDEX IF NOT EXISTS identity_printing_price_audit_history
  ON identity_printing_price_audit(proposal_id, created_at);
CREATE OR REPLACE FUNCTION prevent_identity_printing_price_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'identity_printing_price_audit is append-only';
END;
$$;
DROP TRIGGER IF EXISTS identity_printing_price_audit_immutable ON identity_printing_price_audit;
CREATE TRIGGER identity_printing_price_audit_immutable
  BEFORE UPDATE OR DELETE ON identity_printing_price_audit
  FOR EACH ROW EXECUTE FUNCTION prevent_identity_printing_price_audit_mutation();
