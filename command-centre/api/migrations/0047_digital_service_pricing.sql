-- Versioned, approval-controlled pricing for customer-facing digital services.
BEGIN;

CREATE TABLE digital_service_price_versions (
  id uuid PRIMARY KEY,
  service_code text NOT NULL CHECK (service_code IN ('NIN_VERIFICATION', 'BVN_VERIFICATION')),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  CHECK (customer_price_kobo >= provider_cost_kobo),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK ((status = 'approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
      OR status <> 'approved')
);

CREATE INDEX digital_service_price_versions_current_idx
  ON digital_service_price_versions (service_code, approved_at DESC)
  WHERE status = 'approved';

COMMENT ON TABLE digital_service_price_versions IS
  'Append-only versions of NIN/BVN supplier costs and customer selling prices; only approved versions are shared with customer API.';

COMMIT;
