-- Tenant-scoped in-app notifications with idempotent event keys and delivery audit.
BEGIN;

CREATE TABLE user_notifications (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  recipient_user_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'crm_follow_up_due','crm_assignment','task_assignment','approval_requested',
    'approval_decided','project_update','system_notice'
  )),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 1000),
  resource_type text,
  resource_id uuid,
  dedupe_key text NOT NULL CHECK (length(trim(dedupe_key)) BETWEEN 1 AND 200),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_notification_recipient_membership
    FOREIGN KEY (organisation_id, recipient_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organisation_id, recipient_user_id, dedupe_key)
);

CREATE INDEX idx_user_notifications_inbox
  ON user_notifications(organisation_id, recipient_user_id, created_at DESC);
CREATE INDEX idx_user_notifications_unread
  ON user_notifications(organisation_id, recipient_user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE TABLE notification_delivery_attempts (
  id uuid PRIMARY KEY,
  notification_id uuid NOT NULL REFERENCES user_notifications(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app','email','push','sms')),
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  status text NOT NULL CHECK (status IN ('pending','sent','failed','skipped')),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  provider_reference text,
  error_code text,
  UNIQUE (notification_id, channel, attempt_number)
);

COMMENT ON TABLE user_notifications IS
  'Private in-app inbox items; every recipient is an active tenant member at creation time.';
COMMENT ON TABLE notification_delivery_attempts IS
  'Append-only channel delivery attempt history; external delivery workers are not enabled by this migration.';

COMMIT;
