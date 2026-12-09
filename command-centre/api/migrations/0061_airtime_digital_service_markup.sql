-- Admin-managed markup rates. No default rates are inserted.
BEGIN;
ALTER TABLE airtime_data_price_versions DROP CONSTRAINT IF EXISTS airtime_data_price_versions_category_check;
ALTER TABLE airtime_data_price_versions DROP CONSTRAINT IF EXISTS airtime_data_price_versions_check;
ALTER TABLE airtime_data_price_versions ADD CONSTRAINT airtime_data_price_versions_category_check CHECK (category IN ('airtime','data','other_services'));
ALTER TABLE airtime_data_price_versions ADD CONSTRAINT airtime_data_price_versions_item_key_category_check CHECK (
 (category = 'airtime' AND item_key ~ '^airtime:[0-9]{1,3}:[1-9][0-9]{0,7}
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
COMMIT;) OR
 (category = 'data' AND item_key ~ '^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}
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
COMMIT;) OR
 (category = 'other_services' AND item_key ~ '^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}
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
COMMIT;)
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