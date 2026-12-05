import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { ProjectAccessScope, ProjectRepository } from "./contracts.js";

interface UserRow { id: string }
interface ProjectRow {
  id: string; reference_code: string; division_id: string; title: string;
  status: "draft" | "planned" | "active" | "on_hold" | "completed" | "cancelled";
  owner_user_id: string | null; start_date: Date | string | null;
  target_date: Date | string | null;
}
const mapProject = (r: ProjectRow) => ({
  id: r.id, referenceCode: r.reference_code, divisionId: r.division_id,
  title: r.title, status: r.status, ownerUserId: r.owner_user_id,
  startDate: r.start_date ? String(r.start_date).slice(0, 10) : null,
  targetDate: r.target_date ? String(r.target_date).slice(0, 10) : null,
});

async function activeActor(tx: ApprovalTransaction, scope: ProjectAccessScope) {
  const result = await tx.query<UserRow>(
    `SELECT u.id FROM platform_users u
     JOIN organisation_memberships m ON m.user_id = u.id
     JOIN organisations o ON o.id = m.organisation_id
     WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
       AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'
     FOR SHARE`,
    [scope.organisationId, scope.actorSubject],
  );
  if (!result.rows[0]) throw new Error("active_organisation_membership_required");
  return result.rows[0].id;
}

/** Tenant- and division-scoped project persistence with transactional audit events. */
export class PostgresProjectRepository implements ProjectRepository {
  constructor(private readonly db: ApprovalDatabase, private readonly uuid: () => string = randomUUID) {}

  async list(scope: ProjectAccessScope, divisionId?: string) {
    const result = await this.db.query<ProjectRow>(
      `SELECT p.id, p.reference_code, p.division_id, p.title, p.status,
              p.owner_user_id, p.start_date, p.target_date
       FROM projects p
       JOIN organisations o ON o.id = p.organisation_id AND o.status = 'active'
       JOIN organisation_memberships m ON m.organisation_id = p.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       WHERE p.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::text IS NULL OR p.division_id = $3)
         AND ($4::boolean = true OR p.division_id = ANY($5::text[]) OR p.id = ANY($6::uuid[]))
       ORDER BY p.created_at DESC LIMIT 200`,
      [scope.organisationId, scope.actorSubject, divisionId ?? null, scope.organisationWide, scope.divisionIds, scope.projectIds],
    );
    return result.rows.map(mapProject);
  }

  async create(scope: ProjectAccessScope, input: {
    referenceCode: string; divisionId: string; title: string;
    status: "draft" | "planned" | "active"; ownerUserId?: string | null;
    startDate?: string | null; targetDate?: string | null;
  }) {
    if (!scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) {
      throw new Error("division_scope_denied");
    }
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const division = await tx.query<{ id: string }>(
        "SELECT id FROM divisions WHERE id = $1 AND is_active = true",
        [input.divisionId],
      );
      if (!division.rows[0]) throw new Error("active_division_required");
      if (input.ownerUserId) {
        const owner = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id = u.id
           WHERE m.organisation_id = $1::uuid AND m.user_id = $2::uuid
             AND m.membership_status = 'active' AND u.is_active = true`,
          [scope.organisationId, input.ownerUserId],
        );
        if (!owner.rows[0]) throw new Error("project_owner_must_be_active_tenant_member");
      }
      const id = this.uuid();
      const inserted = await tx.query<ProjectRow>(
        `INSERT INTO projects
          (id, organisation_id, division_id, reference_code, title, status,
           owner_user_id, start_date, target_date)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid, $8::date, $9::date)
         RETURNING id, reference_code, division_id, title, status,
           owner_user_id, start_date, target_date`,
        [id, scope.organisationId, input.divisionId, input.referenceCode, input.title,
          input.status, input.ownerUserId ?? null, input.startDate ?? null, input.targetDate ?? null],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'project.created', 'project', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, id, this.uuid(),
          JSON.stringify({ referenceCode: input.referenceCode, divisionId: input.divisionId })],
      );
      if (!inserted.rows[0]) throw new Error("project_insert_returned_no_row");
      return mapProject(inserted.rows[0]);
    });
  }
}
