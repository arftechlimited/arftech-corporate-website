-- Admin-managed markup rates. No default rates are inserted.
BEGIN;
ALTER TABLE airtime_data_price_versions DROP CONSTRAINT IF EXISTS airtime_data_price_versions_category_check;
ALTER TABLE airtime_data_price_versions DROP CONSTRAINT IF EXISTS airtime_data_price_versions_check;
ALTER TABLE airtime_data_price_versions ADD CONSTRAINT airtime_data_price_versions_category_check CHECK (category IN ('airtime','data','other_services'));
ALTER TABLE airtime_data_price_versions ADD CONSTRAINT airtime_data_price_versions_item_key_category_check CHECK (
 (category = 'airtime' AND item_key ~ '^airtime:[0-9]{1,3}:[1-9][0-9]{0,7}$') OR
 (category = 'data' AND item_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$') OR
 (category = 'other_services' AND item_key ~ '^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
);
CREATE TABLE airtime_data_markup_settings (
 category text PRIMARY KEY CHECK (category IN ('airtime','data','other_services')),
 markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
 updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE airtime_data_markup_setting_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 category text NOT NULL CHECK (category IN ('airtime','data','other_services')),
 markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
 changed_by text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX airtime_data_markup_history_category_time_idx ON airtime_data_markup_setting_history(category,changed_at DESC);
COMMIT;

-- Optional network, bundle and individual digital-service markup overrides.
BEGIN;
CREATE TABLE airtime_data_markup_overrides (
 category text NOT NULL CHECK (category IN ('airtime','data','other_services')),
 scope_type text NOT NULL CHECK (scope_type IN ('network','item','service')),
 scope_key text NOT NULL,
 markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (category, scope_type, scope_key),
 CHECK (
  (scope_type='network' AND ((category='airtime' AND scope_key ~ '^[0-9]{1,3}$') OR (category='data' AND scope_key ~ '^[a-z0-9_-]{1,40}$')))
  OR (scope_type='service' AND category='other_services' AND scope_key ~ '^[a-z0-9_-]{1,40}$')
  OR (scope_type='item' AND (
    (category='airtime' AND scope_key ~ '^airtime:[0-9]{1,3}:[1-9][0-9]{0,7}$') OR
    (category='data' AND scope_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$') OR
    (category='other_services' AND scope_key ~ '^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  ))
 )
);
CREATE TABLE airtime_data_markup_override_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 category text NOT NULL,
 scope_type text NOT NULL,
 scope_key text NOT NULL,
 markup_basis_points integer NOT NULL CHECK (markup_basis_points BETWEEN 0 AND 100000),
 changed_by text NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX airtime_data_markup_override_history_idx ON airtime_data_markup_override_history(category, scope_type, scope_key, changed_at DESC);
COMMIT;
