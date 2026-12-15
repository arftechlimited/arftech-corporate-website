-- Extend the existing pricing audit register for direct supplier-cost publication.
-- Existing audit rows and history are preserved unchanged.
BEGIN;

ALTER TABLE digital_service_approval_audit
  DROP CONSTRAINT digital_service_approval_audit_resource_type_check;

ALTER TABLE digital_service_approval_audit
  ADD CONSTRAINT digital_service_approval_audit_resource_type_check
  CHECK (resource_type = ANY (ARRAY[
    'category_markup'::text,
    'provider_verification'::text,
    'service_supplier_cost'::text
  ]));

COMMIT;
