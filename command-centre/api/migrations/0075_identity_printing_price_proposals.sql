-- Separate customer-price proposals for NIN and BVN slip printing.
-- These records do not activate provider routes or publish prices until approved.
CREATE TABLE IF NOT EXISTS identity_printing_price_proposals (
  id uuid PRIMARY KEY,
  service_code text NOT NULL CHECK (service_code IN ('NIN_SLIP','BVN_SLIP')),
  proposed_customer_price_kobo bigint NOT NULL CHECK (proposed_customer_price_kobo > 0),
  previous_customer_price_kobo bigint CHECK (previous_customer_price_kobo IS NULL OR previous_customer_price_kobo > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','superseded')),
  proposed_by text NOT NULL,
  proposed_at timestamptz NOT NULL DEFAULT now(),
  decided_by text,
  decided_at timestamptz,
  decision_reason text,
  CONSTRAINT identity_printing_price_decision_state CHECK (
    (status='pending' AND decided_by IS NULL AND decided_at IS NULL AND decision_reason IS NULL)
    OR (status IN ('approved','rejected','superseded') AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND decision_reason IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS identity_printing_one_pending_proposal
  ON identity_printing_price_proposals(service_code) WHERE status='pending';
CREATE INDEX IF NOT EXISTS identity_printing_price_history
  ON identity_printing_price_proposals(service_code, proposed_at DESC);
