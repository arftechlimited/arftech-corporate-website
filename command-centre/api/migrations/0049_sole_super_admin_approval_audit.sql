-- Auditable sole-super-admin decisions for provider verification and category markup.
-- This table records the requester, decision maker, decision mode and mandatory reason
-- whenever the sole configured super-admin approves their own proposal.
CREATE TABLE IF NOT EXISTS digital_service_approval_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type text NOT NULL CHECK (resource_type IN ('category_markup','provider_verification')),
  resource_code text NOT NULL,
  proposed_by text NOT NULL,
  approved_by text NOT NULL,
  approval_mode text NOT NULL CHECK (approval_mode IN ('independent','sole_super_admin')),
  reason text NOT NULL CHECK (length(trim(reason)) >= 10),
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS digital_service_approval_audit_resource_idx
  ON digital_service_approval_audit (resource_type, resource_code, decided_at DESC);
