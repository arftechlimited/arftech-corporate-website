-- Append-only operational notes and status history for CRM orders.
BEGIN;

CREATE TABLE crm_order_updates (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL,
  order_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  update_type varchar(16) NOT NULL CHECK (update_type IN ('note','status')),
  note text,
  from_status varchar(24),
  to_status varchar(24),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_order_updates_payload CHECK (
    (update_type='note' AND note IS NOT NULL AND length(btrim(note)) BETWEEN 1 AND 3000
      AND from_status IS NULL AND to_status IS NULL)
    OR
    (update_type='status' AND note IS NULL AND from_status IS NOT NULL AND to_status IS NOT NULL)
  ),
  CONSTRAINT fk_crm_order_updates_order FOREIGN KEY (order_id,organisation_id)
    REFERENCES crm_orders(id,organisation_id) ON DELETE CASCADE,
  CONSTRAINT fk_crm_order_updates_actor FOREIGN KEY (organisation_id,actor_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id)
);

CREATE INDEX idx_crm_order_updates_timeline
  ON crm_order_updates(organisation_id,order_id,created_at DESC);

COMMIT;
