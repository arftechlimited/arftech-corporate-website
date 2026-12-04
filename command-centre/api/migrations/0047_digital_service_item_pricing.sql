-- Versioned, approval-controlled item pricing for airtime, data bundles, and catalogue services.
-- Existing NIN/BVN pricing remains in digital_service_price_versions.
BEGIN;
CREATE TABLE digital_service_item_price_versions (
  id uuid PRIMARY KEY,
  item_key text NOT NULL CHECK (length(item_key) BETWEEN 1 AND 180 AND item_key ~ '^[a-z0-9][a-z0-9._:-]*$'),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  CHECK (customer_price_kobo >= provider_cost_kobo),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK ((status = 'approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL) OR status <> 'approved')
);
CREATE INDEX digital_service_item_price_versions_current_idx ON digital_service_item_price_versions (item_key, approved_at DESC) WHERE status = 'approved';
CREATE INDEX digital_service_item_price_versions_history_idx ON digital_service_item_price_versions (item_key, created_at DESC);
COMMENT ON TABLE digital_service_item_price_versions IS 'Append-only approval-controlled item prices for airtime, data bundles and catalogue services. Supplier costs remain private to Command Centre.';
COMMENT ON COLUMN digital_service_item_price_versions.item_key IS 'Stable normalized customer API pricing key; must match the exact catalogue item or provider plan key.';
COMMENT ON COLUMN digital_service_item_price_versions.customer_price_kobo IS 'Approved customer selling price in kobo; only this value may be shared with the customer API.';
COMMIT;
