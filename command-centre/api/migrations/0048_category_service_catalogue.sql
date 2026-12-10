-- Category-based digital service catalogue and markup approval foundation.
-- All customer-facing categories and services start disabled. This migration does not
-- activate providers, create transactions, or publish prices.

CREATE TABLE IF NOT EXISTS digital_service_categories (
  category_code text PRIMARY KEY,
  display_name text NOT NULL,
  description text NOT NULL DEFAULT '',
  markup_percent numeric(7,3) NOT NULL DEFAULT 0 CHECK (markup_percent >= 0 AND markup_percent <= 500),
  status text NOT NULL DEFAULT 'disabled' CHECK (status IN ('disabled','pending','approved')),
  proposed_markup_percent numeric(7,3) CHECK (proposed_markup_percent IS NULL OR (proposed_markup_percent >= 0 AND proposed_markup_percent <= 500)),
  proposed_by text,
  proposed_at timestamptz,
  approved_by text,
  approved_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (status = 'pending' AND proposed_markup_percent IS NOT NULL AND proposed_by IS NOT NULL)
    OR status <> 'pending'
  )
);

CREATE TABLE IF NOT EXISTS digital_service_catalog (
  service_code text PRIMARY KEY,
  category_code text NOT NULL REFERENCES digital_service_categories(category_code),
  display_name text NOT NULL,
  provider_code text,
  provider_readiness_status text NOT NULL DEFAULT 'unverified'
    CHECK (provider_readiness_status IN ('unverified','pending_review','verified','rejected')),
  provider_readiness_verified_by text,
  provider_readiness_verified_at timestamptz,
  status text NOT NULL DEFAULT 'disabled' CHECK (status IN ('disabled','pending','approved')),
  activation_proposed_by text,
  activation_proposed_at timestamptz,
  activation_approved_by text,
  activation_approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (provider_readiness_status = 'verified'
      AND provider_readiness_verified_by IS NOT NULL
      AND provider_readiness_verified_at IS NOT NULL)
    OR provider_readiness_status <> 'verified'
  ),
  CHECK (
    (status = 'pending' AND activation_proposed_by IS NOT NULL AND activation_proposed_at IS NOT NULL)
    OR status <> 'pending'
  ),
  CHECK (
    (status = 'approved' AND activation_approved_by IS NOT NULL AND activation_approved_at IS NOT NULL)
    OR status <> 'approved'
  )
);

INSERT INTO digital_service_categories (category_code, display_name, description) VALUES
 ('AIRTIME','Airtime','Mobile airtime top-ups'),
 ('DATA','Data bundles','Mobile data bundles'),
 ('VOICE_SMS','Voice & SMS bundles','Network voice and SMS bundles'),
 ('ELECTRICITY','Electricity','Prepaid and postpaid electricity'),
 ('CABLE_TV','Cable TV','Television subscriptions'),
 ('EXAM_PINS','Examination PINs','JAMB, WAEC, NECO and other supported exam PINs'),
 ('IDENTITY','Identity services','NIN and BVN verification and modification'),
 ('GOV_BUSINESS','Government & business services','TIN and CAC services'),
 ('BULK_MESSAGING','Bulk messaging','Bulk SMS and supported messaging packages'),
 ('INTERNET','Internet subscriptions','Fixed and wireless internet subscriptions')
ON CONFLICT (category_code) DO NOTHING;

INSERT INTO digital_service_catalog (service_code, category_code, display_name) VALUES
 ('MTN_AIRTIME','AIRTIME','MTN airtime'),
 ('AIRTEL_AIRTIME','AIRTIME','Airtel airtime'),
 ('GLO_AIRTIME','AIRTIME','Glo airtime'),
 ('NINE_MOBILE_AIRTIME','AIRTIME','9mobile airtime'),
 ('MTN_DATA','DATA','MTN data'),
 ('AIRTEL_DATA','DATA','Airtel data'),
 ('GLO_DATA','DATA','Glo data'),
 ('NINE_MOBILE_DATA','DATA','9mobile data'),
 ('MTN_VOICE_SMS','VOICE_SMS','MTN voice & SMS'),
 ('AIRTEL_VOICE_SMS','VOICE_SMS','Airtel voice & SMS'),
 ('GLO_VOICE_SMS','VOICE_SMS','Glo voice & SMS'),
 ('NINE_MOBILE_VOICE_SMS','VOICE_SMS','9mobile voice & SMS'),
 ('ELECTRICITY_PREPAID','ELECTRICITY','Electricity prepaid'),
 ('ELECTRICITY_POSTPAID','ELECTRICITY','Electricity postpaid'),
 ('DSTV','CABLE_TV','DStv'),
 ('GOTV','CABLE_TV','GOtv'),
 ('STARTIMES','CABLE_TV','StarTimes'),
 ('JAMB_PIN','EXAM_PINS','JAMB PIN'),
 ('WAEC_PIN','EXAM_PINS','WAEC PIN'),
 ('NECO_PIN','EXAM_PINS','NECO PIN'),
 ('NIN_VERIFICATION','IDENTITY','NIN verification'),
 ('NIN_MODIFICATION','IDENTITY','NIN modification'),
 ('BVN_VERIFICATION','IDENTITY','BVN verification'),
 ('BVN_MODIFICATION','IDENTITY','BVN modification'),
 ('TIN_SERVICES','GOV_BUSINESS','TIN services'),
 ('CAC_SERVICES','GOV_BUSINESS','CAC services'),
 ('BULK_SMS','BULK_MESSAGING','Bulk SMS'),
 ('SMILE_INTERNET','INTERNET','Smile internet'),
 ('SPECTRANET_INTERNET','INTERNET','Spectranet internet')
ON CONFLICT (service_code) DO NOTHING;

CREATE INDEX IF NOT EXISTS digital_service_catalog_category_idx
  ON digital_service_catalog (category_code, status);
