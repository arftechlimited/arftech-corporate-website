-- Add NABTEB to the examination PIN catalogue.
-- The service remains disabled and provider readiness remains unverified.
INSERT INTO digital_service_catalog (service_code, category_code, display_name)
VALUES ('NABTEB_PIN', 'EXAM_PINS', 'NABTEB PIN')
ON CONFLICT (service_code) DO NOTHING;
