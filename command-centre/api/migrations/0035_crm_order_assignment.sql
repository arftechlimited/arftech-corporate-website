-- Add an optional active organisation staff owner to each operational order.
BEGIN;

ALTER TABLE crm_orders ADD COLUMN assigned_to_user_id uuid;
ALTER TABLE crm_orders ADD CONSTRAINT fk_crm_orders_assignee_membership FOREIGN KEY (organisation_id,assigned_to_user_id) REFERENCES organisation_memberships(organisation_id,user_id);
CREATE INDEX idx_crm_orders_assignee ON crm_orders(organisation_id,assigned_to_user_id,status) WHERE assigned_to_user_id IS NOT NULL;

COMMIT;
