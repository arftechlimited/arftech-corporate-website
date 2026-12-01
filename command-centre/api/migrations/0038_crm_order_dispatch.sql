BEGIN;

ALTER TABLE crm_orders
  ADD COLUMN dispatch_date date,
  ADD COLUMN delivery_provider varchar(160),
  ADD COLUMN driver_name varchar(160),
  ADD COLUMN driver_phone varchar(40),
  ADD COLUMN proof_of_delivery_reference varchar(160),
  ADD COLUMN delivered_date date;

ALTER TABLE crm_orders
  ADD CONSTRAINT chk_crm_orders_dispatch_dates
  CHECK (delivered_date IS NULL OR (dispatch_date IS NOT NULL AND delivered_date >= dispatch_date));

ALTER TABLE crm_orders
  ADD CONSTRAINT chk_crm_orders_driver_phone
  CHECK (driver_phone IS NULL OR driver_phone ~ '^[+0-9() .-]{7,40}$');

COMMIT;
