BEGIN;

ALTER TABLE crm_orders
  ADD COLUMN delivery_received_by varchar(160),
  ADD COLUMN delivery_receiver_relationship varchar(80),
  ADD COLUMN delivery_confirmation_note varchar(1000),
  ADD COLUMN delivery_confirmation_date date,
  ADD COLUMN delivery_confirmation_time time;

ALTER TABLE crm_orders
  ADD CONSTRAINT chk_crm_orders_delivery_confirmation
  CHECK (
    (delivery_received_by IS NULL AND delivery_confirmation_date IS NULL AND delivery_confirmation_time IS NULL)
    OR
    (delivery_received_by IS NOT NULL AND btrim(delivery_received_by) <> ''
      AND delivery_confirmation_date IS NOT NULL AND delivery_confirmation_time IS NOT NULL)
  );

COMMIT;
