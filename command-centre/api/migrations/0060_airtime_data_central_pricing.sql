-- Separate, approval-controlled central prices for airtime and data.
-- This intentionally does not alter the existing NIN/BVN pricing workflow.
BEGIN;

CREATE TABLE airtime_data_price_versions (
  id uuid PRIMARY KEY,
  item_key text NOT NULL CHECK (item_key = lower(item_key)),
  category text NOT NULL CHECK (category IN ('airtime', 'data')),
  CHECK (
    (category = 'airtime' AND item_key ~ '^airtime:[0-9]{1,3}:[1-9][0-9]{0,7}$')
    OR
    (category = 'data' AND item_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  ),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  CHECK (customer_price_kobo >= provider_cost_kobo),
  version integer,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK (
    (status = 'pending' AND version IS NULL AND approved_by IS NULL AND approved_at IS NULL)
    OR
    (status IN ('approved', 'superseded') AND version > 0 AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX airtime_data_price_versions_key_version_idx
  ON airtime_data_price_versions (item_key, version)
  WHERE version IS NOT NULL;

CREATE UNIQUE INDEX airtime_data_price_versions_one_current_idx
  ON airtime_data_price_versions (item_key)
  WHERE status = 'approved';

CREATE INDEX airtime_data_price_versions_pending_idx
  ON airtime_data_price_versions (created_at DESC)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION protect_approved_airtime_data_price()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.version IS NOT NULL
       OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'airtime/data prices must enter as pending proposals';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('approved', 'superseded') THEN
    IF TG_OP = 'DELETE'
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.item_key IS DISTINCT FROM OLD.item_key
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.provider_cost_kobo IS DISTINCT FROM OLD.provider_cost_kobo
       OR NEW.customer_price_kobo IS DISTINCT FROM OLD.customer_price_kobo
       OR NEW.version IS DISTINCT FROM OLD.version
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NOT (OLD.status = 'approved' AND NEW.status = 'superseded')
    THEN
      RAISE EXCEPTION 'approved airtime/data price versions are immutable';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER airtime_data_price_versions_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON airtime_data_price_versions
  FOR EACH ROW EXECUTE FUNCTION protect_approved_airtime_data_price();

COMMENT ON TABLE airtime_data_price_versions IS
  'Independent append-only, independently approved NGN airtime/data prices. Supplier costs are internal only.';

COMMIT;
)
    OR
    (category = 'data' AND item_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  ),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  CHECK (customer_price_kobo >= provider_cost_kobo),
  version integer,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK (
    (status = 'pending' AND version IS NULL AND approved_by IS NULL AND approved_at IS NULL)
    OR
    (status IN ('approved', 'superseded') AND version > 0 AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX airtime_data_price_versions_key_version_idx
  ON airtime_data_price_versions (item_key, version)
  WHERE version IS NOT NULL;

CREATE UNIQUE INDEX airtime_data_price_versions_one_current_idx
  ON airtime_data_price_versions (item_key)
  WHERE status = 'approved';

CREATE INDEX airtime_data_price_versions_pending_idx
  ON airtime_data_price_versions (created_at DESC)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION protect_approved_airtime_data_price()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.version IS NOT NULL
       OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'airtime/data prices must enter as pending proposals';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('approved', 'superseded') THEN
    IF TG_OP = 'DELETE'
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.item_key IS DISTINCT FROM OLD.item_key
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.provider_cost_kobo IS DISTINCT FROM OLD.provider_cost_kobo
       OR NEW.customer_price_kobo IS DISTINCT FROM OLD.customer_price_kobo
       OR NEW.version IS DISTINCT FROM OLD.version
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NOT (OLD.status = 'approved' AND NEW.status = 'superseded')
    THEN
      RAISE EXCEPTION 'approved airtime/data price versions are immutable';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER airtime_data_price_versions_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON airtime_data_price_versions
  FOR EACH ROW EXECUTE FUNCTION protect_approved_airtime_data_price();

COMMENT ON TABLE airtime_data_price_versions IS
  'Independent append-only, independently approved NGN airtime/data prices. Supplier costs are internal only.';

COMMIT;
)
    OR
    (category = 'data' AND item_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  ),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  CHECK (customer_price_kobo >= provider_cost_kobo),
  version integer,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK (
    (status = 'pending' AND version IS NULL AND approved_by IS NULL AND approved_at IS NULL)
    OR
    (status IN ('approved', 'superseded') AND version > 0 AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX airtime_data_price_versions_key_version_idx
  ON airtime_data_price_versions (item_key, version)
  WHERE version IS NOT NULL;

CREATE UNIQUE INDEX airtime_data_price_versions_one_current_idx
  ON airtime_data_price_versions (item_key)
  WHERE status = 'approved';

CREATE INDEX airtime_data_price_versions_pending_idx
  ON airtime_data_price_versions (created_at DESC)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION protect_approved_airtime_data_price()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.version IS NOT NULL
       OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'airtime/data prices must enter as pending proposals';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('approved', 'superseded') THEN
    IF TG_OP = 'DELETE'
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.item_key IS DISTINCT FROM OLD.item_key
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.provider_cost_kobo IS DISTINCT FROM OLD.provider_cost_kobo
       OR NEW.customer_price_kobo IS DISTINCT FROM OLD.customer_price_kobo
       OR NEW.version IS DISTINCT FROM OLD.version
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NOT (OLD.status = 'approved' AND NEW.status = 'superseded')
    THEN
      RAISE EXCEPTION 'approved airtime/data price versions are immutable';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER airtime_data_price_versions_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON airtime_data_price_versions
  FOR EACH ROW EXECUTE FUNCTION protect_approved_airtime_data_price();

COMMENT ON TABLE airtime_data_price_versions IS
  'Independent append-only, independently approved NGN airtime/data prices. Supplier costs are internal only.';

COMMIT;
)
    OR
    (category = 'data' AND item_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  ),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo > 0),
  CHECK (customer_price_kobo >= provider_cost_kobo),
  version integer,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK (
    (status = 'pending' AND version IS NULL AND approved_by IS NULL AND approved_at IS NULL)
    OR
    (status IN ('approved', 'superseded') AND version > 0 AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX airtime_data_price_versions_key_version_idx
  ON airtime_data_price_versions (item_key, version)
  WHERE version IS NOT NULL;

CREATE UNIQUE INDEX airtime_data_price_versions_one_current_idx
  ON airtime_data_price_versions (item_key)
  WHERE status = 'approved';

CREATE INDEX airtime_data_price_versions_pending_idx
  ON airtime_data_price_versions (created_at DESC)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION protect_approved_airtime_data_price()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.version IS NOT NULL
       OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'airtime/data prices must enter as pending proposals';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('approved', 'superseded') THEN
    IF TG_OP = 'DELETE'
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.item_key IS DISTINCT FROM OLD.item_key
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.provider_cost_kobo IS DISTINCT FROM OLD.provider_cost_kobo
       OR NEW.customer_price_kobo IS DISTINCT FROM OLD.customer_price_kobo
       OR NEW.version IS DISTINCT FROM OLD.version
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NOT (OLD.status = 'approved' AND NEW.status = 'superseded')
    THEN
      RAISE EXCEPTION 'approved airtime/data price versions are immutable';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER airtime_data_price_versions_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON airtime_data_price_versions
  FOR EACH ROW EXECUTE FUNCTION protect_approved_airtime_data_price();

COMMENT ON TABLE airtime_data_price_versions IS
  'Independent append-only, independently approved NGN airtime/data prices. Supplier costs are internal only.';

COMMIT;
