-- Give each identity service its own markup policy without changing supplier costs,
-- customer price versions, provider readiness, or activation status.
-- New policies start disabled with a 0% proposal; an authorised review must approve them.

INSERT INTO digital_service_categories
  (category_code, display_name, description, markup_percent, status,
   proposed_markup_percent, proposed_by, proposed_at)
VALUES
  ('BVN_VERIFICATION', 'BVN Verification Pricing', 'Independent markup policy for BVN verification.', 0, 'disabled', 0, 'system:migration', now()),
  ('BVN_MODIFICATION', 'BVN Modification Pricing', 'Independent markup policy for individual BVN modification options.', 0, 'disabled', 0, 'system:migration', now()),
  ('NIN_VERIFICATION', 'NIN Verification Pricing', 'Independent markup policy for NIN verification.', 0, 'disabled', 0, 'system:migration', now()),
  ('NIN_MODIFICATION', 'NIN Modification Pricing', 'Independent markup policy for individual NIN modification options.', 0, 'disabled', 0, 'system:migration', now())
ON CONFLICT (category_code) DO NOTHING;

UPDATE digital_service_catalog
SET category_code = service_code,
    updated_at = now()
WHERE service_code IN (
  'BVN_VERIFICATION',
  'BVN_MODIFICATION',
  'NIN_VERIFICATION',
  'NIN_MODIFICATION'
)
AND category_code = 'IDENTITY';
-- Extend the existing audit constraint for the independent identity-markup approval event.
ALTER TABLE digital_service_approval_audit
  DROP CONSTRAINT digital_service_approval_audit_resource_type_check;

ALTER TABLE digital_service_approval_audit
  ADD CONSTRAINT digital_service_approval_audit_resource_type_check
  CHECK (resource_type = ANY (ARRAY[
    'category_markup'::text,
    'provider_verification'::text,
    'service_supplier_cost'::text,
    'identity_service_markup'::text
  ]));
