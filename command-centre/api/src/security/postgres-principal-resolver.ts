import type { AuthenticatedPrincipal, PlatformRole } from "./principal.js";
import type { SessionPrincipalResolver } from "./session-authentication.js";
import type { SessionSqlClient, ActiveWebSession } from "./postgres-session-store.js";

interface PrincipalRow {
  subject: string;
  organisation_id: string;
  roles: string[] | null;
  division_ids: string[] | null;
  project_ids: string[] | null;
}

/**
 * Resolves authorization exclusively from provisioned platform records.
 * OIDC/session identity proves who signed in; platform_users, memberships,
 * user_roles and project_members determine what that identity may access.
 *
 * A user with zero or multiple active organisation memberships is denied until
 * an explicit tenant-selection flow is implemented.
 */
export class PostgresPrincipalResolver implements SessionPrincipalResolver {
  constructor(private readonly db: SessionSqlClient) {}

  async resolve(session: ActiveWebSession): Promise<AuthenticatedPrincipal | null> {
    if (!session.identityProvider || !session.identitySubject ||
        session.identityProvider.length > 160 || session.identitySubject.length > 255) {
      return null;
    }

    const result = await this.db.query<PrincipalRow>(
      `WITH active_memberships AS (
         SELECT om.organisation_id, om.user_id, count(*) OVER (PARTITION BY om.user_id) AS membership_count
         FROM organisation_memberships om
         JOIN organisations o ON o.id = om.organisation_id AND o.status = 'active'
         WHERE om.membership_status = 'active'
       )
       SELECT
         pu.identity_subject AS subject,
         am.organisation_id::text AS organisation_id,
         COALESCE(array_agg(DISTINCT ur.role) FILTER (WHERE ur.role IS NOT NULL), ARRAY[]::text[]) AS roles,
         COALESCE(array_agg(DISTINCT ur.division_id) FILTER (WHERE ur.division_id IS NOT NULL), ARRAY[]::text[]) AS division_ids,
         COALESCE(array_agg(DISTINCT pm.project_id::text) FILTER (WHERE pm.project_id IS NOT NULL AND p.id IS NOT NULL), ARRAY[]::text[]) AS project_ids
       FROM platform_users pu
       JOIN active_memberships am ON am.user_id = pu.id
       LEFT JOIN user_roles ur ON ur.user_id = pu.id
       LEFT JOIN project_members pm ON pm.user_id = pu.id
       LEFT JOIN projects p ON p.id = pm.project_id AND p.organisation_id = am.organisation_id
       WHERE pu.identity_provider = $1
         AND pu.identity_subject = $2
         AND pu.is_active = true
         AND am.membership_count = 1
       GROUP BY pu.identity_subject, am.organisation_id`,
      [session.identityProvider, session.identitySubject],
    );

    const row = result.rows[0];
    if (!row || row.subject !== session.identitySubject || !row.organisation_id) return null;

    const allowedRoles = new Set<PlatformRole>([
      "super_admin", "executive", "division_lead", "project_manager",
      "finance", "staff", "client_partner", "pricing_editor", "pricing_approver",
    ]);
    const roles = (row.roles ?? []).filter((role): role is PlatformRole =>
      allowedRoles.has(role as PlatformRole));
    if (roles.length !== (row.roles ?? []).length) {
      throw new Error("invalid_persisted_platform_role");
    }

    return {
      subject: row.subject,
      organisationId: row.organisation_id,
      roles,
      divisionIds: [...new Set(row.division_ids ?? [])],
      projectIds: [...new Set(row.project_ids ?? [])],
    };
  }
}
