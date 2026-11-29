import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { TaskAccessScope, TaskRepository, UpdateTask } from "./contracts.js";

interface UserRow { id: string }
interface TaskRow {
  id: string; division_id: string; project_id: string | null; title: string;
  description: string | null; status: "todo" | "in_progress" | "blocked" | "done" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent"; assignee_user_id: string | null;
  due_at: Date | string | null; completed_at: Date | string | null;
}
const iso = (v: Date | string | null) => v ? new Date(v).toISOString() : null;
const mapTask = (r: TaskRow) => ({
  id: r.id, divisionId: r.division_id, projectId: r.project_id, title: r.title,
  description: r.description, status: r.status, priority: r.priority,
  assigneeUserId: r.assignee_user_id, dueAt: iso(r.due_at), completedAt: iso(r.completed_at),
});
async function activeActor(tx: ApprovalTransaction, scope: TaskAccessScope) {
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
async function validateAssignee(tx: ApprovalTransaction, organisationId: string, assigneeId: string | null | undefined) {
  if (!assigneeId) return;
  const result = await tx.query<{ id: string }>(
    `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id = u.id
     WHERE m.organisation_id = $1::uuid AND m.user_id = $2::uuid
       AND m.membership_status = 'active' AND u.is_active = true`,
    [organisationId, assigneeId],
  );
  if (!result.rows[0]) throw new Error("task_assignee_must_be_active_tenant_member");
}

/** Tenant-, division- and project-scoped task persistence. */
export class PostgresTaskRepository implements TaskRepository {
  constructor(private readonly db: ApprovalDatabase, private readonly uuid: () => string = randomUUID) {}

  async list(scope: TaskAccessScope, filters: { divisionId?: string; status?: TaskRow["status"] }) {
    const membership = await this.db.query<UserRow>(
      `SELECT u.id FROM platform_users u
       JOIN organisation_memberships m ON m.user_id = u.id
       JOIN organisations o ON o.id = m.organisation_id
       WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
         AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'`,
      [scope.organisationId, scope.actorSubject],
    );
    if (!membership.rows[0]) throw new Error("active_organisation_membership_required");
    const result = await this.db.query<TaskRow>(
      `SELECT t.id, t.division_id, t.project_id, t.title, t.description, t.status,
              t.priority, t.assignee_user_id, t.due_at, t.completed_at
       FROM tasks t
       WHERE t.organisation_id = $1::uuid
         AND ($2::text IS NULL OR t.division_id = $2)
         AND ($3::text IS NULL OR t.status = $3)
         AND ($4::boolean = true OR t.division_id = ANY($5::text[])
              OR t.project_id = ANY($6::uuid[]) OR t.assignee_user_id = $7::uuid)
       ORDER BY t.due_at NULLS LAST, t.created_at DESC LIMIT 200`,
      [scope.organisationId, filters.divisionId ?? null, filters.status ?? null,
        scope.organisationWide, scope.divisionIds, scope.projectIds, membership.rows[0].id],
    );
    return result.rows.map(mapTask);
  }

  async create(scope: TaskAccessScope, input: {
    divisionId: string; projectId?: string | null; title: string;
    description?: string | null; priority: TaskRow["priority"];
    assigneeUserId?: string | null; dueAt?: string | null;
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
      if (input.projectId) {
        const project = await tx.query<{ id: string }>(
          `SELECT id FROM projects WHERE id = $1::uuid AND organisation_id = $2::uuid
             AND division_id = $3 AND status <> 'cancelled'`,
          [input.projectId, scope.organisationId, input.divisionId],
        );
        if (!project.rows[0]) throw new Error("task_project_must_match_tenant_and_division");
      }
      await validateAssignee(tx, scope.organisationId, input.assigneeUserId);
      const id = this.uuid();
      const inserted = await tx.query<TaskRow>(
        `INSERT INTO tasks
          (id, organisation_id, division_id, project_id, title, description,
           priority, assignee_user_id, created_by_user_id, due_at)
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7, $8::uuid, $9::uuid, $10::timestamptz)
         RETURNING id, division_id, project_id, title, description, status,
           priority, assignee_user_id, due_at, completed_at`,
        [id, scope.organisationId, input.divisionId, input.projectId ?? null, input.title,
          input.description ?? null, input.priority, input.assigneeUserId ?? null, actorId, input.dueAt ?? null],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'task.created', 'task', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, id, this.uuid(),
          JSON.stringify({ divisionId: input.divisionId, projectId: input.projectId ?? null })],
      );
      if (!inserted.rows[0]) throw new Error("task_insert_returned_no_row");
      if (input.assigneeUserId && input.assigneeUserId !== actorId) {
        await tx.query(
          `INSERT INTO user_notifications
            (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'task_assignment','Task assigned to you',$4,'task',$5::uuid,$6)`,
          [this.uuid(),scope.organisationId,input.assigneeUserId,
            `You have been assigned: ${input.title}`,id,`task-assignment:${id}:${this.uuid()}`],
        );
      }
      return mapTask(inserted.rows[0]);
    });
  }

  async update(scope: TaskAccessScope, taskId: string, input: UpdateTask) {
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const locked = await tx.query<TaskRow>(
        `SELECT t.id, t.division_id, t.project_id, t.title, t.description, t.status,
                t.priority, t.assignee_user_id, t.due_at, t.completed_at
         FROM tasks t WHERE t.id = $1::uuid AND t.organisation_id = $2::uuid
           AND ($3::boolean = true OR t.division_id = ANY($4::text[])
                OR t.project_id = ANY($5::uuid[]) OR t.assignee_user_id = $6::uuid)
         FOR UPDATE`,
        [taskId, scope.organisationId, scope.organisationWide, scope.divisionIds, scope.projectIds, actorId],
      );
      const current = locked.rows[0];
      if (!current) return null;
      if (input.assigneeUserId !== undefined) await validateAssignee(tx, scope.organisationId, input.assigneeUserId);

      const fields: string[] = [];
      const values: unknown[] = [];
      const add = (column: string, value: unknown, cast = "") => {
        values.push(value);
        fields.push(`${column} = $${values.length}${cast}`);
      };
      if (input.title !== undefined) add("title", input.title);
      if (input.description !== undefined) add("description", input.description);
      if (input.status !== undefined) {
        add("status", input.status);
        add("completed_at", input.status === "done" ? new Date().toISOString() : null, "::timestamptz");
      }
      if (input.priority !== undefined) add("priority", input.priority);
      if (input.assigneeUserId !== undefined) add("assignee_user_id", input.assigneeUserId, "::uuid");
      if (input.dueAt !== undefined) add("due_at", input.dueAt, "::timestamptz");
      values.push(taskId, scope.organisationId);
      const updated = await tx.query<TaskRow>(
        `UPDATE tasks SET ${fields.join(", ")}, updated_at = now()
         WHERE id = $${values.length - 1}::uuid AND organisation_id = $${values.length}::uuid
         RETURNING id, division_id, project_id, title, description, status,
           priority, assignee_user_id, due_at, completed_at`,
        values,
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'task.updated', 'task', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, taskId, this.uuid(), JSON.stringify({ fields: Object.keys(input) })],
      );
      const updatedTask = updated.rows[0];
      const newAssignee = updatedTask?.assignee_user_id;
      if (input.assigneeUserId !== undefined && updatedTask && newAssignee && newAssignee !== current.assignee_user_id && newAssignee !== actorId) {
        await tx.query(
          `INSERT INTO user_notifications
            (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'task_assignment','Task assigned to you',$4,'task',$5::uuid,$6)`,
          [this.uuid(),scope.organisationId,newAssignee,`You have been assigned: ${updatedTask.title}`,
            taskId,`task-assignment:${taskId}:${this.uuid()}`],
        );
      }
      return updated.rows[0] ? mapTask(updated.rows[0]) : null;
    });
  }
}
