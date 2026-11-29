-- Per-user, per-tenant in-app notification preferences.
BEGIN;

CREATE TABLE notification_preferences (
  organisation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'crm_follow_up_due','crm_assignment','task_assignment','approval_requested',
    'approval_decided','project_update','system_notice'
  )),
  in_app_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organisation_id,user_id,event_type),
  CONSTRAINT fk_notification_preferences_membership
    FOREIGN KEY (organisation_id,user_id)
    REFERENCES organisation_memberships(organisation_id,user_id) ON DELETE CASCADE
);

CREATE FUNCTION enforce_notification_preference() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM notification_preferences p
    WHERE p.organisation_id=NEW.organisation_id
      AND p.user_id=NEW.recipient_user_id
      AND p.event_type=NEW.event_type
      AND p.in_app_enabled=false
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notification_preference_before_insert
BEFORE INSERT ON user_notifications
FOR EACH ROW EXECUTE FUNCTION enforce_notification_preference();

COMMENT ON TABLE notification_preferences IS
  'Per-user in-app event preferences; missing rows mean enabled by default.';
COMMIT;
