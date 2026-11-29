import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";
import type { NotificationAccessScope, NotificationRepository } from "./contracts.js";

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
