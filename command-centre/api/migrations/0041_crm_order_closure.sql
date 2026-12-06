BEGIN;

ALTER TABLE crm_orders
  ADD COLUMN closed_at timestamptz,
  ADD COLUMN closed_by_user_id uuid REFERENCES platform_users(id) ON DELETE SET NULL,
  ADD COLUMN closure_note varchar(1000);

ALTER TABLE crm_orders
  ADD CONSTRAINT chk_crm_orders_closure_metadata
  CHECK (
    (status <> 'fulfilled' AND closed_at IS NULL)
    OR
    (status = 'fulfilled' AND closed_at IS NOT NULL)
  );

CREATE INDEX idx_crm_orders_closed
  ON crm_orders (organisation_id, closed_at DESC)
  WHERE closed_at IS NOT NULL;

COMMIT;
