-- Add a distinct SME Data pricing category, separate from Regular Data.
-- Existing approved prices and their versions are preserved unchanged.
BEGIN;

ALTER TABLE airtime_data_price_versions
  DROP CONSTRAINT IF EXISTS airtime_data_price_versions_category_check;
ALTER TABLE airtime_data_price_versions
  ADD CONSTRAINT airtime_data_price_versions_category_check
  CHECK (category IN ('airtime', 'data', 'sme_data', 'other_services'));

ALTER TABLE airtime_data_price_versions
  DROP CONSTRAINT IF EXISTS airtime_data_price_versions_item_key_category_check;
ALTER TABLE airtime_data_price_versions
  ADD CONSTRAINT airtime_data_price_versions_item_key_category_check CHECK (
    (category = 'airtime' AND item_key ~ '^airtime:(100|101|102|103):[1-9][0-9]{0,7}$') OR
    (category = 'data' AND item_key ~ '^data:(mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$') OR
    (category = 'sme_data' AND item_key ~ '^sme-data:(mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$') OR
    (category = 'other_services' AND item_key ~ '^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
  );

ALTER TABLE airtime_data_markup_settings
  DROP CONSTRAINT IF EXISTS airtime_data_markup_settings_category_check;
ALTER TABLE airtime_data_markup_settings
  ADD CONSTRAINT airtime_data_markup_settings_category_check
  CHECK (category IN ('airtime', 'data', 'sme_data', 'other_services'));

ALTER TABLE airtime_data_markup_setting_history
  DROP CONSTRAINT IF EXISTS airtime_data_markup_setting_history_category_check;
ALTER TABLE airtime_data_markup_setting_history
  ADD CONSTRAINT airtime_data_markup_setting_history_category_check
  CHECK (category IN ('airtime', 'data', 'sme_data', 'other_services'));

ALTER TABLE airtime_data_markup_overrides
  DROP CONSTRAINT IF EXISTS airtime_data_markup_overrides_category_check;
ALTER TABLE airtime_data_markup_overrides
  ADD CONSTRAINT airtime_data_markup_overrides_category_check
  CHECK (category IN ('airtime', 'data', 'sme_data', 'other_services'));

ALTER TABLE airtime_data_markup_override_history
  DROP CONSTRAINT IF EXISTS airtime_data_markup_override_history_category_check;
ALTER TABLE airtime_data_markup_override_history
  ADD CONSTRAINT airtime_data_markup_override_history_category_check
  CHECK (category IN ('airtime', 'data', 'sme_data', 'other_services'));

ALTER TABLE airtime_data_markup_overrides
  DROP CONSTRAINT IF EXISTS airtime_data_markup_overrides_check;
ALTER TABLE airtime_data_markup_overrides
  ADD CONSTRAINT airtime_data_markup_overrides_check CHECK (
    (scope_type = 'network' AND (
      (category = 'airtime' AND scope_key IN ('100', '101', '102', '103')) OR
      (category = 'data' AND scope_key IN ('mtn-data', 'airtel-data', 'glo-data', 'etisalat-data')) OR
      (category = 'sme_data' AND scope_key IN ('mtn', 'airtel', 'glo', '9mobile'))
    )) OR
    (scope_type = 'service' AND category = 'other_services' AND scope_key ~ '^[a-z0-9_-]{1,40}$') OR
    (scope_type = 'item' AND (
      (category = 'airtime' AND scope_key ~ '^airtime:(100|101|102|103):[1-9][0-9]{0,7}$') OR
      (category = 'data' AND scope_key ~ '^data:(mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$') OR
      (category = 'sme_data' AND scope_key ~ '^sme-data:(mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$') OR
      (category = 'other_services' AND scope_key ~ '^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$')
    ))
  );

COMMIT;
