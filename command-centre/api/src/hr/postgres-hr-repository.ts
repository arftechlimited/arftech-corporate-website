import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { HrRepository, HrScope, LifecycleRepository } from "./contracts.js";

interface UserRow { id: string }
interface StaffRow {
  id: string; user_id: string; employee_code: string; division_id: string; job_title: string;
  employment_status: "active" | "on_leave" | "suspended" | "exited";
  start_date: Date | string; end_date: Date | string | null; manager_user_id: string | null;
  created_at: Date | string; display_name: string; email: string;
}
interface AttendanceRow {
  id: string; staff_profile_id: string; work_date: Date | string; clock_in_at: Date | string;
  clock_out_at: Date | string | null; status: "present" | "late" | "half_day";
}
interface AnnouncementRow {
  id: string; title: string; body: string; division_id: string | null;
  published_at: Date | string; expires_at: Date | string | null;
}
interface LeaveRow {
  id: string; staff_profile_id: string; leave_type: "annual" | "sick" | "maternity" | "paternity" | "compassionate" | "unpaid" | "other";
  start_date: Date | string; end_date: Date | string; reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled"; approval_id: string; created_at: Date | string;
}
const isoDate = (v: Date | string) => v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
const mapStaff = (r: StaffRow) => ({
  id: r.id, userId: r.user_id, employeeCode: r.employee_code, divisionId: r.division_id,
  jobTitle: r.job_title, employmentStatus: r.employment_status, startDate: isoDate(r.start_date),
  endDate: r.end_date ? isoDate(r.end_date) : null, managerUserId: r.manager_user_id,
  createdAt: new Date(r.created_at).toISOString(), displayName: r.display_name, email: r.email,
});
const mapLeave = (r: LeaveRow) => ({
  id: r.id, employeeProfileId: r.staff_profile_id, leaveType: r.leave_type,
  startDate: isoDate(r.start_date), endDate: isoDate(r.end_date), reason: r.reason,
  status: r.status, approvalId: r.approval_id, createdAt: new Date(r.created_at).toISOString(),
});
async function activeActor(tx: ApprovalTransaction, scope: HrScope) {
  const r = await tx.query<UserRow>(
    `SELECT u.id FROM platform_users u
     JOIN organisation_memberships m ON m.user_id = u.id
     JOIN organisations o ON o.id = m.organisation_id
     WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
       AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'
     FOR SHARE`,
    [scope.organisationId, scope.actorSubject],
  );
  if (!r.rows[0]) throw new Error("active_organisation_membership_required");
  return r.rows[0].id;
}

/** Tenant-aware HR repository. Identity credentials and payroll/medical identifiers are deliberately excluded. */
export class PostgresHrRepository implements HrRepository, LifecycleRepository {
  constructor(private readonly db: ApprovalDatabase, private readonly uuid: () => string = randomUUID) {}

  async listStaff(scope: HrScope, divisionId?: string) {
    const result = await this.db.query<StaffRow>(
      `SELECT s.id, s.user_id, s.employee_code, s.division_id, s.job_title,
              s.employment_status, s.start_date, s.end_date, s.manager_user_id,
              s.created_at, u.display_name, u.email
       FROM staff_profiles s
       JOIN platform_users u ON u.id = s.user_id AND u.is_active = true
       JOIN organisation_memberships m ON m.organisation_id = s.organisation_id
         AND m.user_id = s.user_id AND m.membership_status = 'active'
       JOIN organisations o ON o.id = s.organisation_id AND o.status = 'active'
       WHERE s.organisation_id = $1::uuid
         AND EXISTS (SELECT 1 FROM organisation_memberships actor_m
           JOIN platform_users actor_u ON actor_u.id = actor_m.user_id
           WHERE actor_m.organisation_id = s.organisation_id
             AND actor_m.membership_status = 'active' AND actor_u.is_active = true
             AND actor_u.identity_subject = $2)
         AND ($3::text IS NULL OR s.division_id = $3)
         AND ($4::boolean = true OR s.division_id = ANY($5::text[]))
       ORDER BY u.display_name LIMIT 500`,
      [scope.organisationId, scope.actorSubject, divisionId ?? null, scope.organisationWide, scope.divisionIds],
    );
    return result.rows.map(mapStaff);
  }

  async createStaff(scope: HrScope, input: {
    userId: string; employeeCode: string; divisionId: string; jobTitle: string;
    startDate: string; managerUserId?: string | null;
  }) {
    if (!scope.roles.some((r) => r === "super_admin" || r === "executive")) {
      throw new Error("hr_staff_admin_role_required");
    }
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      if (!scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) {
        throw new Error("division_scope_denied");
      }
      const result = await tx.query<StaffRow>(
        `INSERT INTO staff_profiles
          (id, organisation_id, user_id, employee_code, division_id, job_title, start_date,
           manager_user_id, created_by_user_id)
         SELECT $1::uuid, $2::uuid, member.user_id, $4, $5, $6, $7::date, $8::uuid, $9::uuid
         FROM organisation_memberships member
         JOIN platform_users target ON target.id = member.user_id AND target.is_active = true
         WHERE member.organisation_id = $2::uuid AND member.user_id = $3::uuid
           AND member.membership_status = 'active'
           AND ($8::uuid IS NULL OR EXISTS (
             SELECT 1 FROM organisation_memberships manager
             JOIN platform_users manager_user ON manager_user.id = manager.user_id
             WHERE manager.organisation_id = $2::uuid AND manager.user_id = $8::uuid
               AND manager.membership_status = 'active' AND manager_user.is_active = true
           ))
         RETURNING id, user_id, employee_code, division_id, job_title, employment_status,
           start_date, end_date, manager_user_id, created_at,
           (SELECT display_name FROM platform_users WHERE id = user_id) AS display_name,
           (SELECT email FROM platform_users WHERE id = user_id) AS email`,
        [this.uuid(), scope.organisationId, input.userId, input.employeeCode, input.divisionId,
          input.jobTitle, input.startDate, input.managerUserId ?? null, actorId],
      );
      if (!result.rows[0]) throw new Error("staff_target_or_manager_not_an_active_member");
      return mapStaff(result.rows[0]);
    });
  }

  async listLeaveRequests(scope: HrScope, filters: { status?: "pending" | "approved" | "rejected" | "cancelled" }) {
    const result = await this.db.query<LeaveRow>(
      `SELECT l.id, l.staff_profile_id, l.leave_type, l.start_date, l.end_date,
              l.reason, l.status, l.approval_id, l.created_at
       FROM leave_requests l
       JOIN staff_profiles s ON s.id = l.staff_profile_id
       JOIN organisations o ON o.id = l.organisation_id AND o.status = 'active'
       JOIN organisation_memberships m ON m.organisation_id = l.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       WHERE l.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::text IS NULL OR l.status = $3)
         AND ($4::boolean = true OR (s.division_id = ANY($5::text[]) AND $6::boolean = true) OR s.user_id = u.id)
       ORDER BY l.created_at DESC LIMIT 200`,
      [scope.organisationId, scope.actorSubject, filters.status ?? null,
        scope.organisationWide, scope.divisionIds,
        scope.roles.some((role) => role === "super_admin" || role === "executive" || role === "division_lead")],
    );
    return result.rows.map(mapLeave);
  }

  async createLeaveRequest(scope: HrScope, input: {
    leaveType: "annual" | "sick" | "maternity" | "paternity" | "compassionate" | "unpaid" | "other";
    startDate: string; endDate: string; reason: string;
  }) {
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const profile = await tx.query<{ id: string; employee_code: string }>(
        `SELECT id, employee_code FROM staff_profiles
         WHERE organisation_id = $1::uuid AND user_id = $2::uuid
           AND employment_status = 'active' FOR UPDATE`,
        [scope.organisationId, actorId],
      );
      const staff = profile.rows[0];
      if (!staff) throw new Error("active_staff_profile_required");
      const leaveId = this.uuid();
      const approvalId = this.uuid();
      const approval = await tx.query<{ id: string }>(
        `INSERT INTO approvals
          (id, organisation_id, requested_by_user_id, approval_type, resource_type, resource_id, summary)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'leave', 'leave_request', $4, $5)
         RETURNING id`,
        [approvalId, scope.organisationId, actorId, leaveId,
          `Leave request (${input.leaveType}) for ${staff.employee_code}`],
      );
      if (!approval.rows[0]) throw new Error("leave_approval_insert_failed");
      const inserted = await tx.query<LeaveRow>(
        `INSERT INTO leave_requests
          (id, organisation_id, staff_profile_id, leave_type, start_date, end_date, reason, approval_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::date, $6::date, $7, $8::uuid)
         RETURNING id, staff_profile_id, leave_type, start_date, end_date, reason, status, approval_id, created_at`,
        [leaveId, scope.organisationId, staff.id, input.leaveType,
          input.startDate, input.endDate, input.reason, approvalId],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'hr.leave_submitted',
           'leave_request', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, leaveId, this.uuid(),
          JSON.stringify({ leaveType: input.leaveType, startDate: input.startDate, endDate: input.endDate })],
      );
      if (!inserted.rows[0]) throw new Error("leave_request_insert_failed");
      return mapLeave(inserted.rows[0]);
    });
  }

  async listAttendance(scope: HrScope, filters: { from?: string; to?: string }) {
    const result = await this.db.query<AttendanceRow>(
      `SELECT a.id, a.staff_profile_id, a.work_date, a.clock_in_at, a.clock_out_at, a.status
       FROM attendance_records a
       JOIN staff_profiles s ON s.id = a.staff_profile_id AND s.organisation_id = a.organisation_id
       JOIN organisation_memberships actor_m ON actor_m.organisation_id = a.organisation_id
       JOIN platform_users actor_u ON actor_u.id = actor_m.user_id AND actor_u.is_active = true
       JOIN organisations o ON o.id = a.organisation_id AND o.status = 'active'
       WHERE a.organisation_id = $1::uuid AND actor_u.identity_subject = $2
         AND actor_m.membership_status = 'active'
         AND ($3::date IS NULL OR a.work_date >= $3::date)
         AND ($4::date IS NULL OR a.work_date <= $4::date)
         AND ($5::boolean = true OR (s.division_id = ANY($6::text[]) AND $7::boolean = true) OR s.user_id = actor_u.id)
       ORDER BY a.work_date DESC, a.clock_in_at DESC LIMIT 200`,
      [scope.organisationId, scope.actorSubject, filters.from ?? null, filters.to ?? null,
        scope.organisationWide, scope.divisionIds,
        scope.roles.some((role) => role === "super_admin" || role === "executive" || role === "division_lead")],
    );
    return result.rows.map((r) => ({
      id: r.id, staffProfileId: r.staff_profile_id, workDate: isoDate(r.work_date),
      clockInAt: new Date(r.clock_in_at).toISOString(),
      clockOutAt: r.clock_out_at ? new Date(r.clock_out_at).toISOString() : null,
      status: r.status,
    }));
  }

  async clockIn(scope: HrScope) {
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const profile = await tx.query<{ id: string }>(
        `SELECT id FROM staff_profiles
         WHERE organisation_id = $1::uuid AND user_id = $2::uuid
           AND employment_status = 'active' FOR UPDATE`,
        [scope.organisationId, actorId],
      );
      if (!profile.rows[0]) throw new Error("active_staff_profile_required");
      const inserted = await tx.query<AttendanceRow>(
        `INSERT INTO attendance_records (id, organisation_id, staff_profile_id, work_date, clock_in_at)
         VALUES ($1::uuid, $2::uuid, $3::uuid, CURRENT_DATE, now())
         RETURNING id, staff_profile_id, work_date, clock_in_at, clock_out_at, status`,
        [this.uuid(), scope.organisationId, profile.rows[0].id],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("attendance_clock_in_failed");
      return {
        id: row.id, staffProfileId: row.staff_profile_id, workDate: isoDate(row.work_date),
        clockInAt: new Date(row.clock_in_at).toISOString(), clockOutAt: null, status: row.status,
      };
    });
  }

  async clockOut(scope: HrScope) {
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const updated = await tx.query<AttendanceRow>(
        `UPDATE attendance_records a SET clock_out_at = now(), updated_at = now()
         FROM staff_profiles s
         WHERE a.staff_profile_id = s.id AND a.organisation_id = $1::uuid
           AND s.organisation_id = a.organisation_id AND s.user_id = $2::uuid
           AND s.employment_status = 'active' AND a.work_date = CURRENT_DATE
           AND a.clock_out_at IS NULL
         RETURNING a.id, a.staff_profile_id, a.work_date, a.clock_in_at, a.clock_out_at, a.status`,
        [scope.organisationId, actorId],
      );
      const row = updated.rows[0];
      if (!row) throw new Error("open_attendance_record_not_found");
      return {
        id: row.id, staffProfileId: row.staff_profile_id, workDate: isoDate(row.work_date),
        clockInAt: new Date(row.clock_in_at).toISOString(),
        clockOutAt: row.clock_out_at ? new Date(row.clock_out_at).toISOString() : null,
        status: row.status,
      };
    });
  }

  async listAnnouncements(scope: HrScope) {
    const result = await this.db.query<AnnouncementRow>(
      `SELECT a.id, a.title, a.body, a.division_id, a.published_at, a.expires_at
       FROM internal_announcements a
       JOIN organisation_memberships m ON m.organisation_id = a.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       JOIN organisations o ON o.id = a.organisation_id AND o.status = 'active'
       WHERE a.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND a.published_at <= now() AND (a.expires_at IS NULL OR a.expires_at > now())
         AND (a.division_id IS NULL OR $3::boolean = true OR a.division_id = ANY($4::text[]))
       ORDER BY a.published_at DESC LIMIT 100`,
      [scope.organisationId, scope.actorSubject, scope.organisationWide, scope.divisionIds],
    );
    return result.rows.map((r) => ({
      id: r.id, title: r.title, body: r.body, divisionId: r.division_id,
      publishedAt: new Date(r.published_at).toISOString(),
      expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    }));
  }

  async createAnnouncement(scope: HrScope, input: {
    title: string; body: string; divisionId?: string | null; expiresAt?: string | null;
  }) {
    const isPublisher = scope.roles.some((r) => r === "super_admin" || r === "executive" || r === "division_lead");
    if (!isPublisher) throw new Error("announcement_publisher_role_required");
    const divisionId = input.divisionId ?? null;
    if (divisionId && !scope.organisationWide && !scope.divisionIds.includes(divisionId)) {
      throw new Error("division_scope_denied");
    }
    if (!divisionId && !scope.organisationWide) {
      throw new Error("organisation_wide_announcement_not_permitted");
    }
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const inserted = await tx.query<AnnouncementRow>(
        `INSERT INTO internal_announcements
          (id, organisation_id, division_id, title, body, published_by_user_id, expires_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $7::timestamptz)
         RETURNING id, title, body, division_id, published_at, expires_at`,
        [this.uuid(), scope.organisationId, divisionId, input.title, input.body, actorId, input.expiresAt ?? null],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("announcement_publish_failed");
      return {
        id: row.id, title: row.title, body: row.body, divisionId: row.division_id,
        publishedAt: new Date(row.published_at).toISOString(),
        expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      };
    });
  }

  async listLifecycleCases(scope: HrScope) {
    const result = await this.db.query<{
      id: string; staff_profile_id: string; employee_code: string; employee_name: string;
      division_id: string; lifecycle_type: "onboarding" | "offboarding";
      status: "open" | "in_progress" | "completed" | "cancelled";
      target_date: Date | string | null; created_at: Date | string; completed_at: Date | string | null;
      task_id: string | null; task_title: string | null; task_category: string | null;
      task_status: string | null; assigned_to_user_id: string | null;
      task_due_date: Date | string | null; task_completed_at: Date | string | null;
    }>(
      `SELECT c.id, c.staff_profile_id, s.employee_code, u.display_name AS employee_name,
              s.division_id, c.lifecycle_type, c.status, c.target_date, c.created_at, c.completed_at,
              t.id AS task_id, t.title AS task_title, t.category AS task_category,
              t.status AS task_status, t.assigned_to_user_id, t.due_date AS task_due_date,
              t.completed_at AS task_completed_at
       FROM staff_lifecycle_cases c
       JOIN staff_profiles s ON s.id = c.staff_profile_id AND s.organisation_id = c.organisation_id
       JOIN platform_users u ON u.id = s.user_id
       JOIN organisation_memberships actor_m ON actor_m.organisation_id = c.organisation_id
       JOIN platform_users actor_u ON actor_u.id = actor_m.user_id AND actor_u.is_active = true
       JOIN organisations o ON o.id = c.organisation_id AND o.status = 'active'
       LEFT JOIN staff_lifecycle_tasks t ON t.case_id = c.id AND t.organisation_id = c.organisation_id
       WHERE c.organisation_id = $1::uuid AND actor_u.identity_subject = $2
         AND actor_m.membership_status = 'active'
         AND ($3::boolean = true OR (s.division_id = ANY($4::text[]) AND $5::boolean = true) OR s.user_id = actor_u.id)
       ORDER BY c.created_at DESC, t.created_at ASC LIMIT 1000`,
      [scope.organisationId, scope.actorSubject, scope.organisationWide, scope.divisionIds,
        scope.roles.some((role) => role === "super_admin" || role === "executive" || role === "division_lead")],
    );
    const cases = new Map<string, {
      id: string; staffProfileId: string; employeeCode: string; employeeName: string;
      divisionId: string; type: "onboarding" | "offboarding"; status: string;
      targetDate: string | null; createdAt: string; completedAt: string | null;
      tasks: Array<Record<string, unknown>>;
    }>();
    for (const r of result.rows) {
      let item = cases.get(r.id);
      if (!item) {
        item = {
          id: r.id, staffProfileId: r.staff_profile_id, employeeCode: r.employee_code,
          employeeName: r.employee_name, divisionId: r.division_id, type: r.lifecycle_type,
          status: r.status, targetDate: r.target_date ? isoDate(r.target_date) : null,
          createdAt: new Date(r.created_at).toISOString(),
          completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null, tasks: [],
        };
        cases.set(r.id, item);
      }
      if (r.task_id) item.tasks.push({
        id: r.task_id, caseId: r.id, title: r.task_title, category: r.task_category,
        status: r.task_status, assignedToUserId: r.assigned_to_user_id,
        dueDate: r.task_due_date ? isoDate(r.task_due_date) : null,
        completedAt: r.task_completed_at ? new Date(r.task_completed_at).toISOString() : null,
      });
    }
    return [...cases.values()];
  }

  async createLifecycleCase(scope: HrScope, input: {
    staffProfileId: string; type: "onboarding" | "offboarding"; targetDate?: string | null;
  }) {
    if (!scope.roles.some((r) => r === "super_admin" || r === "executive" || r === "division_lead")) {
      throw new Error("lifecycle_manager_role_required");
    }
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const profile = await tx.query<{ id: string; division_id: string; employee_code: string; display_name: string }>(
        `SELECT s.id, s.division_id, s.employee_code, u.display_name
         FROM staff_profiles s JOIN platform_users u ON u.id = s.user_id AND u.is_active = true
         WHERE s.id = $1::uuid AND s.organisation_id = $2::uuid FOR SHARE OF s`,
        [input.staffProfileId, scope.organisationId],
      );
      const staff = profile.rows[0];
      if (!staff) throw new Error("staff_profile_not_found");
      if (!scope.organisationWide && !scope.divisionIds.includes(staff.division_id)) {
        throw new Error("division_scope_denied");
      }
      const result = await tx.query<{ id: string; created_at: Date | string }>(
        `INSERT INTO staff_lifecycle_cases
          (id, organisation_id, staff_profile_id, lifecycle_type, target_date, created_by_user_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::date, $6::uuid)
         RETURNING id, created_at`,
        [this.uuid(), scope.organisationId, input.staffProfileId, input.type, input.targetDate ?? null, actorId],
      );
      const created = result.rows[0];
      if (!created) throw new Error("lifecycle_case_create_failed");
      return {
        id: created.id, staffProfileId: input.staffProfileId,
        employeeCode: staff.employee_code, employeeName: staff.display_name,
        divisionId: staff.division_id, type: input.type, status: "open",
        targetDate: input.targetDate ?? null, createdAt: new Date(created.created_at).toISOString(),
        completedAt: null, tasks: [],
      };
    });
  }

  async addLifecycleTask(scope: HrScope, caseId: string, input: {
    title: string; category: "administration" | "it_access" | "equipment" | "handover" | "induction" | "compliance";
    assignedToUserId?: string | null; dueDate?: string | null;
  }) {
    if (!scope.roles.some((r) => r === "super_admin" || r === "executive" || r === "division_lead")) {
      throw new Error("lifecycle_manager_role_required");
    }
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const caseResult = await tx.query<{ division_id: string }>(
        `SELECT s.division_id FROM staff_lifecycle_cases c
         JOIN staff_profiles s ON s.id = c.staff_profile_id AND s.organisation_id = c.organisation_id
         WHERE c.id = $1::uuid AND c.organisation_id = $2::uuid
           AND c.status NOT IN ('completed', 'cancelled') FOR UPDATE OF c`,
        [caseId, scope.organisationId],
      );
      const row = caseResult.rows[0];
      if (!row) throw new Error("lifecycle_case_not_found_or_closed");
      if (!scope.organisationWide && !scope.divisionIds.includes(row.division_id)) throw new Error("division_scope_denied");
      if (input.assignedToUserId) {
        const assignee = await tx.query<{ id: string }>(
          `SELECT user_id AS id FROM organisation_memberships
           WHERE organisation_id = $1::uuid AND user_id = $2::uuid AND membership_status = 'active'`,
          [scope.organisationId, input.assignedToUserId],
        );
        if (!assignee.rows[0]) throw new Error("lifecycle_assignee_not_in_organisation");
      }
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO staff_lifecycle_tasks
          (id, organisation_id, case_id, title, category, assigned_to_user_id, due_date, created_by_user_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::uuid, $7::date, $8::uuid)
         RETURNING id`,
        [this.uuid(), scope.organisationId, caseId, input.title, input.category,
          input.assignedToUserId ?? null, input.dueDate ?? null, actorId],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error("lifecycle_task_create_failed");
      return { id, caseId, title: input.title, category: input.category, status: "todo",
        assignedToUserId: input.assignedToUserId ?? null, dueDate: input.dueDate ?? null, completedAt: null };
    });
  }

  async updateLifecycleTask(scope: HrScope, taskId: string, input: { status: "todo" | "in_progress" | "blocked" | "done" | "cancelled" }) {
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const result = await tx.query<{
        id: string; case_id: string; title: string; category: "administration" | "it_access" | "equipment" | "handover" | "induction" | "compliance";
        status: "todo" | "in_progress" | "blocked" | "done" | "cancelled";
        assigned_to_user_id: string | null; due_date: Date | string | null; completed_at: Date | string | null;
        division_id: string; assigned_user_id: string | null;
      }>(
        `UPDATE staff_lifecycle_tasks t
         SET status = $3, completed_at = CASE WHEN $3 = 'done' THEN now() ELSE NULL END
         FROM staff_lifecycle_cases c
         JOIN staff_profiles s ON s.id = c.staff_profile_id AND s.organisation_id = c.organisation_id
         WHERE t.case_id = c.id AND t.organisation_id = c.organisation_id
           AND t.id = $1::uuid AND t.organisation_id = $2::uuid
           AND c.status NOT IN ('completed', 'cancelled')
           AND ($4::boolean = true OR s.division_id = ANY($5::text[]))
           AND ($6::boolean = true OR t.assigned_to_user_id = $7::uuid)
         RETURNING t.id, t.case_id, t.title, t.category, t.status, t.assigned_to_user_id,
                   t.due_date, t.completed_at, s.division_id, t.assigned_to_user_id AS assigned_user_id`,
        [taskId, scope.organisationId, input.status, scope.organisationWide, scope.divisionIds,
          scope.roles.some((role) => role === "super_admin" || role === "executive" || role === "division_lead"), actorId],
      );
      const r = result.rows[0];
      if (!r) throw new Error("lifecycle_task_not_found_or_forbidden");
      if (r.assigned_user_id && r.assigned_user_id !== actorId && !scope.roles.some((role) =>
        role === "super_admin" || role === "executive" || role === "division_lead")) {
        throw new Error("lifecycle_task_assignee_or_manager_required");
      }
      return {
        id: r.id, caseId: r.case_id, title: r.title, category: r.category,
        status: r.status, assignedToUserId: r.assigned_to_user_id,
        dueDate: r.due_date ? isoDate(r.due_date) : null,
        completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
      };
    });
  }
}
