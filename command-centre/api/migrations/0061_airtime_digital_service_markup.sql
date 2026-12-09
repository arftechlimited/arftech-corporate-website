-- Admin-managed markup rates. No default rates are inserted.
BEGIN;
ALTER TABLE airtime_data_price_versions DROP CONSTRAINT IF EXISTS airtime_data_price_versions_category_check;
ALTER TABLE airtime_data_price_versions ADD CONSTRAINT airtime_data_price_versions_category_check CHECK (category IN ('airtime','data','other_services'));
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