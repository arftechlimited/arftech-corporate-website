-- Store operational delivery information for CRM orders.
BEGIN;

ALTER TABLE crm_orders
  ADD COLUMN delivery_recipient_name varchar(160),
  ADD COLUMN delivery_phone varchar(40),
  ADD COLUMN delivery_address varchar(1000),
  ADD COLUMN delivery_reference varchar(120),
  ADD COLUMN delivery_instructions varchar(1000),
  ADD CONSTRAINT crm_orders_delivery_contact_complete CHECK (
    (delivery_recipient_name IS NULL AND delivery_phone IS NULL AND delivery_address IS NULL)
    OR
    (length(trim(delivery_recipient_name)) > 0 AND length(trim(delivery_phone)) > 0
      AND length(trim(delivery_address)) > 0)
  );

COMMIT;
