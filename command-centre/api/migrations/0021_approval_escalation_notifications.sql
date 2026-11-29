-- Approval-stage escalation history and inbox event support.
BEGIN;
ALTER TABLE approval_history DROP CONSTRAINT approval_history_event_type_check;
ALTER TABLE approval_history ADD CONSTRAINT approval_history_event_type_check
  CHECK (event_type IN ('submitted','approved','rejected','cancelled','stage_approved','escalated'));
ALTER TABLE user_notifications DROP CONSTRAINT user_notifications_event_type_check;
ALTER TABLE user_notifications ADD CONSTRAINT user_notifications_event_type_check
  CHECK (event_type IN (
    'crm_follow_up_due','crm_assignment','task_assignment','approval_requested',
    'approval_decided','approval_escalated','project_update','system_notice'
  ));
ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_event_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_event_type_check
  CHECK (event_type IN (
    'crm_follow_up_due','crm_assignment','task_assignment','approval_requested',
    'approval_decided','approval_escalated','project_update','system_notice'
  ));
COMMENT ON COLUMN approval_history.event_type IS
  'Includes escalated: a stage exceeded its policy window and escalation notifications were created; no decision is implied.';
COMMIT;
