import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";
import { randomUUID } from "node:crypto";
import type { CreateNotificationInput, NotificationAccessScope, NotificationEventType, NotificationRepository } from "./contracts.js";

interface NotificationRow {
  id: string; event_type: string; title: string; body: string;
  resource_type: string | null; resource_id: string | null;
  read_at: Date | string | null; created_at: Date | string;
}
const mapNotification = (row: NotificationRow) => ({
  id: row.id, eventType: row.event_type, title: row.title, body: row.body,
  resourceType: row.resource_type, resourceId: row.resource_id,
  readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
  createdAt: new Date(row.created_at).toISOString(),
});

/** Inbox access is resolved from the verified identity subject and active tenant membership. */
export class PostgresNotificationRepository implements NotificationRepository {
  constructor(private readonly db: ApprovalDatabase) {}


  async create(organisationId: string, input: CreateNotificationInput) {
    return this.db.transaction(async (tx) => {
      const recipient = await tx.query<{ id: string }>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         WHERE u.id=$1::uuid AND m.organisation_id=$2::uuid
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE`, [input.recipientUserId, organisationId]);
      if (!recipient.rows[0]) throw new Error("notification_recipient_must_be_active_tenant_member");
      const preference = await tx.query<{ in_app_enabled: boolean }>(
        `SELECT in_app_enabled FROM notification_preferences
         WHERE organisation_id=$1::uuid AND user_id=$2::uuid AND event_type=$3`,
        [organisationId,input.recipientUserId,input.eventType],
      );
      if (preference.rows[0]?.in_app_enabled === false) return null;
      const inserted = await tx.query<NotificationRow>(
        `INSERT INTO user_notifications
          (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::uuid,$9)
         ON CONFLICT (organisation_id,recipient_user_id,dedupe_key) DO NOTHING
         RETURNING id,event_type,title,body,resource_type,resource_id,read_at,created_at`,
        [randomUUID(),organisationId,input.recipientUserId,input.eventType,input.title,input.body,
          input.resourceType??null,input.resourceId??null,input.dedupeKey]);
      if (inserted.rows[0]) {
        await tx.query(
          `INSERT INTO notification_delivery_attempts (id,notification_id,channel,attempt_number,status)
           VALUES ($1::uuid,$2::uuid,'in_app',1,'sent')`, [randomUUID(),inserted.rows[0].id]);
        return mapNotification(inserted.rows[0]);
      }
      const existing = await tx.query<NotificationRow>(
        `SELECT id,event_type,title,body,resource_type,resource_id,read_at,created_at
         FROM user_notifications WHERE organisation_id=$1::uuid AND recipient_user_id=$2::uuid AND dedupe_key=$3`,
        [organisationId,input.recipientUserId,input.dedupeKey]);
      if (!existing.rows[0]) throw new Error("notification_idempotency_lookup_failed");
      return mapNotification(existing.rows[0]);
    });
  }

  async listPreferences(scope: NotificationAccessScope) {
    const result = await this.db.query<{ event_type: NotificationEventType; in_app_enabled: boolean }>(
      `SELECT event.event_type,COALESCE(p.in_app_enabled,true) AS in_app_enabled
       FROM unnest(ARRAY[
         'crm_follow_up_due','crm_assignment','task_assignment','approval_requested',
         'approval_decided','approval_escalated','project_update','system_notice'
       ]::text[]) AS event(event_type)
       JOIN platform_users u ON u.identity_subject=$2 AND u.is_active=true
       JOIN organisation_memberships m ON m.organisation_id=$1::uuid AND m.user_id=u.id AND m.membership_status='active'
       JOIN organisations o ON o.id=m.organisation_id AND o.status='active'
       LEFT JOIN notification_preferences p
         ON p.organisation_id=m.organisation_id AND p.user_id=m.user_id AND p.event_type=event.event_type
       ORDER BY event.event_type`,
      [scope.organisationId,scope.actorSubject],
    );
    return result.rows.map(row => ({ eventType: row.event_type, inAppEnabled: row.in_app_enabled }));
  }

  async updatePreference(scope: NotificationAccessScope, eventType: NotificationEventType, inAppEnabled: boolean) {
    return this.db.transaction(async tx => {
      const actor = await tx.query<{ id: string }>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE`,
        [scope.organisationId,scope.actorSubject],
      );
      const userId = actor.rows[0]?.id;
      if (!userId) return null;
      const result = await tx.query<{ event_type: string; in_app_enabled: boolean }>(
        `INSERT INTO notification_preferences (organisation_id,user_id,event_type,in_app_enabled)
         VALUES ($1::uuid,$2::uuid,$3,$4)
         ON CONFLICT (organisation_id,user_id,event_type)
         DO UPDATE SET in_app_enabled=EXCLUDED.in_app_enabled,updated_at=now()
         RETURNING event_type,in_app_enabled`,
        [scope.organisationId,userId,eventType,inAppEnabled],
      );
      const row = result.rows[0];
      return row ? { eventType: row.event_type, inAppEnabled: row.in_app_enabled } : null;
    });
  }
  async unreadCount(scope: NotificationAccessScope) {
    const result = await this.db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM user_notifications n
       JOIN organisation_memberships m ON m.organisation_id=n.organisation_id AND m.user_id=n.recipient_user_id
       JOIN platform_users u ON u.id=m.user_id
       JOIN organisations o ON o.id=m.organisation_id
       WHERE n.organisation_id=$1::uuid AND u.identity_subject=$2
         AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         AND n.read_at IS NULL`,
      [scope.organisationId,scope.actorSubject],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async list(scope: NotificationAccessScope, unreadOnly: boolean) {
    const result = await this.db.query<NotificationRow>(
      `SELECT n.id,n.event_type,n.title,n.body,n.resource_type,n.resource_id,n.read_at,n.created_at
       FROM user_notifications n
       JOIN organisation_memberships m
         ON m.organisation_id=n.organisation_id AND m.user_id=n.recipient_user_id
       JOIN platform_users u ON u.id=m.user_id
       JOIN organisations o ON o.id=m.organisation_id
       WHERE n.organisation_id=$1::uuid AND u.identity_subject=$2
         AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         AND ($3::boolean=false OR n.read_at IS NULL)
       ORDER BY n.created_at DESC,n.id DESC LIMIT 100`,
      [scope.organisationId, scope.actorSubject, unreadOnly],
    );
    return result.rows.map(mapNotification);
  }

  async markRead(scope: NotificationAccessScope, notificationId: string) {
    const result = await this.db.query<NotificationRow>(
      `UPDATE user_notifications n SET read_at=COALESCE(n.read_at,now())
       WHERE n.id=$1::uuid AND n.organisation_id=$2::uuid
         AND EXISTS (
           SELECT 1 FROM organisation_memberships m
           JOIN platform_users u ON u.id=m.user_id
           JOIN organisations o ON o.id=m.organisation_id
           WHERE m.organisation_id=n.organisation_id
             AND m.user_id=n.recipient_user_id AND u.identity_subject=$3
             AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         )
       RETURNING n.id,n.event_type,n.title,n.body,n.resource_type,n.resource_id,n.read_at,n.created_at`,
      [notificationId, scope.organisationId, scope.actorSubject],
    );
    return result.rows[0] ? mapNotification(result.rows[0]) : null;
  }
}
