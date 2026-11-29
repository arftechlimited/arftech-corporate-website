import type { ExecutiveOverviewProvider } from "./overview.js";

export interface SqlResult<Row> { rows: Row[] }
export interface SqlClient {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<SqlResult<Row>>;
}

interface OrganisationCounts {
  active_projects: number;
  projects_at_risk: number;
  open_tasks: number;
  overdue_tasks: number;
  open_enquiries: number;
  pending_approvals: number;
}
interface DivisionCounts {
  division_id: string;
  active_projects: number;
  open_tasks: number;
  overdue_tasks: number;
}

/**
 * PostgreSQL-backed executive metrics.
 * Every query is organisation-scoped and membership is verified before metrics
 * are read. The caller must pass the subject from the verified OIDC token.
 */
export class PostgresExecutiveOverviewProvider implements ExecutiveOverviewProvider {
  constructor(
    private readonly db: SqlClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getOverview(organisationId: string, actorSubject: string) {
    const membership = await this.db.query<{ active: boolean }>(
      `SELECT (o.status = 'active' AND m.membership_status = 'active' AND u.is_active) AS active
       FROM organisation_memberships m
       JOIN organisations o ON o.id = m.organisation_id
       JOIN platform_users u ON u.id = m.user_id
       WHERE m.organisation_id = $1::uuid
         AND u.identity_subject = $2
       LIMIT 1`,
      [organisationId, actorSubject],
    );
    if (membership.rows[0]?.active !== true) {
      throw new Error("active_organisation_membership_required");
    }

    const asOf = this.now();
    const totals = await this.db.query<OrganisationCounts>(
      `SELECT
        (SELECT count(*)::int FROM projects p
          WHERE p.organisation_id = $1::uuid AND p.status = 'active') AS active_projects,
        (SELECT count(*)::int FROM projects p
          WHERE p.organisation_id = $1::uuid AND p.status IN ('active','planned')
            AND p.target_date < $2::date) AS projects_at_risk,
        (SELECT count(*)::int FROM tasks t
          WHERE t.organisation_id = $1::uuid AND t.status NOT IN ('done','cancelled')) AS open_tasks,
        (SELECT count(*)::int FROM tasks t
          WHERE t.organisation_id = $1::uuid AND t.status NOT IN ('done','cancelled')
            AND t.due_at < $2::timestamptz) AS overdue_tasks,
        (SELECT count(*)::int FROM enquiries e
          WHERE e.organisation_id = $1::uuid AND e.status IN ('new','qualified','proposal')) AS open_enquiries,
        (SELECT count(*)::int FROM approvals a
          WHERE a.organisation_id = $1::uuid AND a.status = 'pending') AS pending_approvals`,
      [organisationId, asOf.toISOString()],
    );
    const row = totals.rows[0];
    if (!row) throw new Error("overview_query_returned_no_row");

    const divisionRows = await this.db.query<DivisionCounts>(
      `SELECT d.id AS division_id,
        (SELECT count(*)::int FROM projects p
          WHERE p.organisation_id = $1::uuid AND p.division_id = d.id AND p.status = 'active') AS active_projects,
        (SELECT count(*)::int FROM tasks t
          WHERE t.organisation_id = $1::uuid AND t.division_id = d.id
            AND t.status NOT IN ('done','cancelled')) AS open_tasks,
        (SELECT count(*)::int FROM tasks t
          WHERE t.organisation_id = $1::uuid AND t.division_id = d.id
            AND t.status NOT IN ('done','cancelled') AND t.due_at < $2::timestamptz) AS overdue_tasks
       FROM divisions d
       WHERE d.is_active = true
       ORDER BY d.number`,
      [organisationId, asOf.toISOString()],
    );

    return {
      generatedAt: asOf.toISOString(),
      organisation: {
        activeProjects: row.active_projects,
        projectsAtRisk: row.projects_at_risk,
        openTasks: row.open_tasks,
        overdueTasks: row.overdue_tasks,
        openEnquiries: row.open_enquiries,
        pendingApprovals: row.pending_approvals,
      },
      divisions: divisionRows.rows.map((division) => ({
        divisionId: division.division_id,
        activeProjects: division.active_projects,
        openTasks: division.open_tasks,
        overdueTasks: division.overdue_tasks,
      })),
    };
  }
}
