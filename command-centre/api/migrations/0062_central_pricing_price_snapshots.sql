-- Immutable approved-price versions and transaction price snapshots.
-- This is additive and does not alter existing customer orders or transactions.
BEGIN;

CREATE TABLE central_pricing_price_versions (
  id uuid PRIMARY KEY,
  item_key text NOT NULL REFERENCES central_pricing_items(item_key) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  service_category text NOT NULL CHECK (service_category IN (
    'airtime','data','digital_service','identity','store_product','wallet_funding'
  )),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency='NGN'),
  supplier_cost_kobo bigint NOT NULL CHECK (supplier_cost_kobo >= 0),
  markup_method text NOT NULL CHECK (markup_method IN ('percentage','fixed')),
  markup_value bigint NOT NULL CHECK (markup_value >= 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  approved_by text NOT NULL,
  approved_at timestamptz NOT NULL,
  UNIQUE(item_key,version)
);
CREATE INDEX central_pricing_price_versions_latest_idx
  ON central_pricing_price_versions(item_key,version DESC);

CREATE FUNCTION prevent_central_pricing_version_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'central_pricing_price_versions_are_immutable';
END;
$$;
CREATE TRIGGER central_pricing_price_versions_immutable
BEFORE UPDATE OR DELETE ON central_pricing_price_versions
FOR EACH ROW EXECUTE FUNCTION prevent_central_pricing_version_mutation();

CREATE TABLE central_pricing_transaction_snapshots (
  id uuid PRIMARY KEY,
  transaction_type text NOT NULL CHECK (transaction_type IN (
    'store_order','airtime','data','digital_service','identity','wallet_funding'
  )),
  transaction_id text NOT NULL CHECK (length(trim(transaction_id)) BETWEEN 1 AND 180),
  item_key text NOT NULL,
  price_version_id uuid NOT NULL REFERENCES central_pricing_price_versions(id) ON DELETE RESTRICT,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100000),
  unit_price_kobo bigint NOT NULL CHECK (unit_price_kobo > 0),
  total_price_kobo bigint NOT NULL CHECK (total_price_kobo > 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency='NGN'),
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(transaction_type,transaction_id,item_key),
  CHECK (total_price_kobo = unit_price_kobo * quantity)
);
CREATE INDEX central_pricing_transaction_snapshots_lookup_idx
  ON central_pricing_transaction_snapshots(transaction_type,transaction_id);

CREATE FUNCTION prevent_central_pricing_snapshot_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'central_pricing_transaction_snapshots_are_immutable';
END;
$$;
CREATE TRIGGER central_pricing_transaction_snapshots_immutable
BEFORE UPDATE OR DELETE ON central_pricing_transaction_snapshots
FOR EACH ROW EXECUTE FUNCTION prevent_central_pricing_snapshot_mutation();

COMMIT;
