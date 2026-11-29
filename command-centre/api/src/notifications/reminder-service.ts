import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";

/**
 * Creates at most one reminder per open CRM activity per UTC day.
 * Run from a scheduler; the database unique key makes retries safe.
 */
export async function generateCrmFollowUpReminders(db: ApprovalDatabase): Promise<{ created: number }> {
  return db.transaction(async (tx) => {
    const result = await tx.query<{ id: string }>(
      `WITH inserted AS (
         INSERT INTO user_notifications
           (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
         SELECT gen_random_uuid(),a.organisation_id,a.owner_user_id,
                'crm_follow_up_due','CRM follow-up due',a.subject,'crm_activity',a.id,
                'crm-follow-up:' || a.id::text || ':' || to_char((now() AT TIME ZONE 'UTC')::date,'YYYY-MM-DD')
         FROM crm_activities a
         JOIN organisations o ON o.id=a.organisation_id AND o.status='active'
         JOIN organisation_memberships m
           ON m.organisation_id=a.organisation_id AND m.user_id=a.owner_user_id
              AND m.membership_status='active'
         JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
         WHERE a.owner_user_id IS NOT NULL AND a.completed_at IS NULL
           AND a.due_at IS NOT NULL AND a.due_at <= now() + interval '24 hours'
         ON CONFLICT (organisation_id,recipient_user_id,dedupe_key) DO NOTHING
         RETURNING id
       ), logged AS (
         INSERT INTO notification_delivery_attempts
           (id,notification_id,channel,attempt_number,status)
         SELECT gen_random_uuid(),id,'in_app',1,'sent' FROM inserted
         RETURNING notification_id
       )
       SELECT id FROM inserted`,
    );
    return { created: result.rows.length };
  });
}
