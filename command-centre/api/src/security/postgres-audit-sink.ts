import type { AuditEvent, AuditSink } from "./audit.js";

export interface AuditSqlClient {
  query<Row = unknown>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<{ rows: Row[] }>;
}

/**
 * PostgreSQL audit sink. Actor resolution is deliberately tenant-scoped when
 * an organisation is present. Unresolved actors remain null rather than
 * blocking audit capture; the event still records the request metadata.
 *
 * The runtime DB role should have INSERT and SELECT only on audit_events and
 * no UPDATE/DELETE privileges. Apply migrations 0001 and 0002 first.
 */
export function createPostgresAuditSink(db: AuditSqlClient): AuditSink {
  return async (event: AuditEvent & { organisationId?: string }): Promise<void> => {
    await db.query(
      `INSERT INTO audit_events
        (id, organisation_id, actor_user_id, action, resource_type, outcome,
         request_id, ip_address, user_agent, occurred_at, metadata)
       VALUES (
         $1::uuid,
         $2::uuid,
         CASE
           WHEN $3::text IS NULL THEN NULL
           WHEN $2::uuid IS NULL THEN (
             SELECT id FROM platform_users
             WHERE identity_subject = $3
             ORDER BY created_at ASC LIMIT 1
           )
           ELSE (
             SELECT u.id FROM platform_users u
             JOIN organisation_memberships m ON m.user_id = u.id
             WHERE u.identity_subject = $3
               AND m.organisation_id = $2::uuid
               AND m.membership_status = 'active'
             LIMIT 1
           )
         END,
         $4, $5, $6, $7, $8::inet, $9, $10::timestamptz, $11::jsonb
       )`,
      [
        event.id,
        event.organisationId ?? null,
        event.actorSubject,
        event.action,
        event.resourceType,
        event.outcome,
        event.requestId,
        event.ipAddress,
        event.userAgent,
        event.occurredAt,
        JSON.stringify({}),
      ],
    );
  };
}
