-- Add a lightweight, structured fulfilment checklist to each CRM order.
BEGIN;

ALTER TABLE crm_orders
  ADD COLUMN fulfilment_checklist jsonb NOT NULL DEFAULT
    '{"preparation":false,"qualityCheck":false,"dispatch":false,"deliveryConfirmation":false}'::jsonb,
  ADD CONSTRAINT crm_orders_fulfilment_checklist_shape CHECK (
    jsonb_typeof(fulfilment_checklist)='object'
    AND fulfilment_checklist ?& ARRAY['preparation','qualityCheck','dispatch','deliveryConfirmation']
    AND jsonb_typeof(fulfilment_checklist->'preparation')='boolean'
    AND jsonb_typeof(fulfilment_checklist->'qualityCheck')='boolean'
    AND jsonb_typeof(fulfilment_checklist->'dispatch')='boolean'
    AND jsonb_typeof(fulfilment_checklist->'deliveryConfirmation')='boolean'
  );

COMMIT;
