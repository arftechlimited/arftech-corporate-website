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

/**
 * Escalates overdue pending approval stages to their current authority and
 * configured executive/super-admin oversight roles. It never changes decisions.
 * A transaction advisory lock plus stage-scoped history and notification keys
 * makes concurrent/retried hourly runs idempotent.
 */
export async function generateApprovalEscalationReminders(
  db: ApprovalDatabase,
): Promise<{ approvalsEscalated: number; notificationsCreated: number }> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('arftech:approval-escalation:v1'))");
    const result = await tx.query<{ approval_id: string; stage_number: number; notification_id: string | null }>(
      `WITH overdue AS (
         SELECT a.id AS approval_id,a.organisation_id,a.approval_type,a.summary,
                s.id AS stage_id,s.stage_number,s.approver_roles,s.assigned_to_user_id,
                p.approver_roles AS policy_approver_roles,p.escalation_hours,started.stage_started_at
         FROM approvals a
         JOIN organisations o ON o.id=a.organisation_id AND o.status='active'
         JOIN approval_policies p ON p.organisation_id=a.organisation_id
           AND p.approval_type=a.approval_type AND p.active=true
         JOIN LATERAL (
           SELECT st.id,st.stage_number,st.approver_roles,st.assigned_to_user_id
           FROM approval_stages st
           WHERE st.organisation_id=a.organisation_id AND st.approval_id=a.id
             AND st.decided_at IS NULL
           ORDER BY st.stage_number LIMIT 1
         ) s ON true
         CROSS JOIN LATERAL (
           SELECT COALESCE(
             (SELECT max(h.created_at) FROM approval_history h
              WHERE h.organisation_id=a.organisation_id AND h.approval_id=a.id
                AND h.event_type='stage_approved'
                AND h.metadata->>'nextStage'=s.stage_number::text),
             a.created_at
           ) AS stage_started_at
         ) started
         WHERE a.status='pending'
           AND started.stage_started_at <= now() - make_interval(hours => p.escalation_hours)
           AND NOT EXISTS (
             SELECT 1 FROM approval_history h
             WHERE h.organisation_id=a.organisation_id AND h.approval_id=a.id
               AND h.event_type='escalated'
               AND h.metadata->>'stageNumber'=s.stage_number::text
           )
       ), recipients AS (
         SELECT d.approval_id,d.organisation_id,d.stage_number,d.escalation_hours,d.stage_started_at,
                u.id AS recipient_user_id,d.summary,'current_stage'::text AS recipient_kind
         FROM overdue d
         JOIN organisation_memberships m ON m.organisation_id=d.organisation_id
           AND m.membership_status='active'
         JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
         JOIN user_roles r ON r.user_id=u.id
         WHERE (d.assigned_to_user_id IS NOT NULL AND u.id=d.assigned_to_user_id)
            OR (d.assigned_to_user_id IS NULL AND r.role=ANY(d.approver_roles))
         UNION
         SELECT d.approval_id,d.organisation_id,d.stage_number,d.escalation_hours,d.stage_started_at,
                u.id,d.summary,'oversight'::text
         FROM overdue d
         JOIN organisation_memberships m ON m.organisation_id=d.organisation_id
           AND m.membership_status='active'
         JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
         JOIN user_roles r ON r.user_id=u.id
         WHERE r.role=ANY(d.policy_approver_roles) AND r.role IN ('executive','super_admin')
       ), notified AS (
         INSERT INTO user_notifications
           (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
         SELECT gen_random_uuid(),r.organisation_id,r.recipient_user_id,
                'approval_escalated','Approval stage overdue',
                'Approval "' || left(r.summary,700) || '" is overdue at stage ' || r.stage_number::text ||
                  '. Please review the pending approval.',
                'approval',r.approval_id,
                'approval-escalation:' || r.approval_id::text || ':stage:' || r.stage_number::text
         FROM recipients r
         ON CONFLICT (organisation_id,recipient_user_id,dedupe_key) DO NOTHING
         RETURNING id,resource_id
       ), delivery AS (
         INSERT INTO notification_delivery_attempts
           (id,notification_id,channel,attempt_number,status)
         SELECT gen_random_uuid(),id,'in_app',1,'sent' FROM notified
         RETURNING notification_id
       ), escalated AS (
         INSERT INTO approval_history
           (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata)
         SELECT gen_random_uuid(),d.organisation_id,d.approval_id,'escalated',NULL,
                'Approval stage exceeded its configured escalation window.',
                jsonb_build_object('stageNumber',d.stage_number,'escalationHours',d.escalation_hours,
                  'stageStartedAt',d.stage_started_at,'notificationsCreated',
                  (SELECT count(*) FROM notified n WHERE n.resource_id=d.approval_id))
         FROM overdue d
         WHERE EXISTS (SELECT 1 FROM notified n WHERE n.resource_id=d.approval_id)
         RETURNING approval_id,organisation_id
       )
       SELECT e.approval_id,d.stage_number,n.id AS notification_id
       FROM escalated e JOIN overdue d ON d.approval_id=e.approval_id
       LEFT JOIN notified n ON n.resource_id=e.approval_id`,
    );
    const approvals = new Set(result.rows.map((row) => row.approval_id));
    return { approvalsEscalated: approvals.size, notificationsCreated: result.rows.filter((row) => row.notification_id).length };
  });
}
