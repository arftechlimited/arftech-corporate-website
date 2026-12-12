-- Central, independently approved Airtime / Regular Data / SME Data pricing.
-- Supplier cost is restricted to the staff pricing workspace; the private feed
-- exposes only the approved ARFTECH selling price and immutable version.
BEGIN;

CREATE TABLE public.airtime_data_markup_settings (
  category text PRIMARY KEY CHECK (category IN ('airtime','data','sme_data','other_services')),
  markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.airtime_data_markup_setting_history (
  id bigserial PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('airtime','data','sme_data','other_services')),
  markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX airtime_data_markup_setting_history_category_idx
  ON public.airtime_data_markup_setting_history(category, changed_at DESC);

CREATE TABLE public.airtime_data_markup_overrides (
  category text NOT NULL CHECK (category IN ('airtime','data','sme_data','other_services')),
  scope_type text NOT NULL CHECK (scope_type IN ('network','item','service')),
  scope_key text NOT NULL CHECK (length(scope_key) BETWEEN 1 AND 160),
  markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (category, scope_type, scope_key),
  CHECK (
    (category = 'airtime' AND scope_type IN ('network','item')
      AND ((scope_type = 'network' AND scope_key IN ('100','101','102','103'))
        OR (scope_type = 'item' AND scope_key ~ '^airtime:(100|101|102|103):[1-9][0-9]{0,7}$')))
    OR
    (category = 'data' AND scope_type IN ('network','item')
      AND ((scope_type = 'network' AND scope_key IN ('mtn-data','airtel-data','glo-data','etisalat-data'))
        OR (scope_type = 'item' AND scope_key ~ '^data:(mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$')))
    OR
    (category = 'sme_data' AND scope_type IN ('network','item')
      AND ((scope_type = 'network' AND scope_key IN ('mtn','airtel','glo','9mobile'))
        OR (scope_type = 'item' AND scope_key ~ '^sme-data:(mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$')))
    OR
    (category = 'other_services' AND scope_type = 'service'
      AND scope_key ~ '^[a-z0-9_-]{1,40}$')
  )
);

CREATE TABLE public.airtime_data_markup_override_history (
  id bigserial PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('airtime','data','sme_data','other_services')),
  scope_type text NOT NULL CHECK (scope_type IN ('network','item','service')),
  scope_key text NOT NULL CHECK (length(scope_key) BETWEEN 1 AND 160),
  markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
  changed_by text NOT NULL,
  action text NOT NULL DEFAULT 'updated' CHECK (action IN ('updated','deleted')),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX airtime_data_markup_override_history_scope_idx
  ON public.airtime_data_markup_override_history(category, scope_type, scope_key, changed_at DESC);

CREATE TABLE public.airtime_data_price_versions (
  id uuid PRIMARY KEY,
  item_key text NOT NULL CHECK (length(item_key) BETWEEN 1 AND 160),
  category text NOT NULL CHECK (category IN ('airtime','data','sme_data','other_services')),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  provider_cost_kobo bigint NOT NULL CHECK (provider_cost_kobo > 0),
  customer_price_kobo bigint NOT NULL CHECK (customer_price_kobo >= provider_cost_kobo AND customer_price_kobo > 0),
  version integer,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','superseded')),
  created_by text NOT NULL,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CHECK (
    (category = 'airtime' AND item_key ~ '^airtime:(100|101|102|103):[1-9][0-9]{0,7}$')
    OR (category = 'data' AND item_key ~ '^data:(mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$')
    OR (category = 'sme_data' AND item_key ~ '^sme-data:(mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$')
    OR (category = 'other_services' AND item_key ~ '^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  ),
  CHECK (
    (status = 'pending' AND version IS NULL AND approved_by IS NULL AND approved_at IS NULL)
    OR (status IN ('approved','superseded') AND version > 0 AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX airtime_data_price_versions_item_version_idx
  ON public.airtime_data_price_versions(item_key, version)
  WHERE version IS NOT NULL;
CREATE UNIQUE INDEX airtime_data_price_versions_one_approved_idx
  ON public.airtime_data_price_versions(item_key)
  WHERE status = 'approved';
CREATE INDEX airtime_data_price_versions_admin_idx
  ON public.airtime_data_price_versions(item_key, created_at DESC);
CREATE INDEX airtime_data_price_versions_feed_idx
  ON public.airtime_data_price_versions(item_key, version DESC)
  WHERE status = 'approved';

COMMENT ON TABLE public.airtime_data_price_versions IS
  'Append-only supplier cost and ARFTECH selling-price proposals. Only independently approved current versions are published through the private pricing feed.';
COMMENT ON COLUMN public.airtime_data_price_versions.provider_cost_kobo IS
  'Internal supplier cost in NGN kobo; never included in the customer pricing feed.';
COMMENT ON COLUMN public.airtime_data_price_versions.customer_price_kobo IS
  'ARFTECH approved selling price in NGN kobo; this is the only price supplied to customer checkout.';

COMMIT;
