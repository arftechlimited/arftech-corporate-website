import { z } from "zod";

export const EmploymentStatusSchema = z.enum(["active", "on_leave", "suspended", "exited"]);
export const LeaveTypeSchema = z.enum(["annual", "sick", "maternity", "paternity", "compassionate", "unpaid", "other"]);
export const LeaveStatusSchema = z.enum(["pending", "approved", "rejected", "cancelled"]);

export const StaffProfileSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  employeeCode: z.string().min(2).max(40),
  divisionId: z.string().min(2).max(100),
  jobTitle: z.string().min(2).max(120),
  employmentStatus: EmploymentStatusSchema,
  startDate: z.string().date(),
  endDate: z.string().date().nullable(),
  managerUserId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
  displayName: z.string().min(1).max(160),
  email: z.string().email(),
});
export const CreateStaffProfileSchema = z.object({
  userId: z.string().uuid(),
  employeeCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
  divisionId: z.string().min(2).max(100),
  jobTitle: z.string().trim().min(2).max(120),
  startDate: z.string().date(),
  managerUserId: z.string().uuid().nullable().optional(),
}).strict();

export const LeaveRequestSchema = z.object({
  id: z.string().uuid(),
  employeeProfileId: z.string().uuid(),
  leaveType: LeaveTypeSchema,
  startDate: z.string().date(),
  endDate: z.string().date(),
  reason: z.string().min(10).max(2000),
  status: LeaveStatusSchema,
  approvalId: z.string().uuid(),
  createdAt: z.string().datetime(),
});
export const CreateLeaveRequestSchema = z.object({
  leaveType: LeaveTypeSchema,
  startDate: z.string().date(),
  endDate: z.string().date(),
  reason: z.string().trim().min(10).max(2000),
}).strict().refine((v) => v.endDate >= v.startDate, {
  message: "End date must be on or after start date",
  path: ["endDate"],
});

export const StaffListSchema = z.array(StaffProfileSchema).max(500);
export const LeaveRequestListSchema = z.array(LeaveRequestSchema).max(200);

export interface HrScope {
  organisationId: string;
  actorSubject: string;
  roles: readonly string[];
  divisionIds: readonly string[];
  organisationWide: boolean;
}
export interface HrRepository {
  listStaff(scope: HrScope, divisionId?: string): Promise<unknown>;
  createStaff(scope: HrScope, input: z.infer<typeof CreateStaffProfileSchema>): Promise<unknown>;
  listLeaveRequests(scope: HrScope, filters: { status?: z.infer<typeof LeaveStatusSchema> }): Promise<unknown>;
  createLeaveRequest(scope: HrScope, input: z.infer<typeof CreateLeaveRequestSchema>): Promise<unknown>;
  listAttendance(scope: HrScope, filters: { from?: string; to?: string }): Promise<unknown>;
  clockIn(scope: HrScope): Promise<unknown>;
  clockOut(scope: HrScope): Promise<unknown>;
  listAnnouncements(scope: HrScope): Promise<unknown>;
  createAnnouncement(scope: HrScope, input: z.infer<typeof CreateAnnouncementSchema>): Promise<unknown>;
  listLifecycleCases?(scope: HrScope): Promise<unknown>;
  createLifecycleCase?(scope: HrScope, input: z.infer<typeof CreateLifecycleCaseSchema>): Promise<unknown>;
  addLifecycleTask?(scope: HrScope, caseId: string, input: z.infer<typeof CreateLifecycleTaskSchema>): Promise<unknown>;
  updateLifecycleTask?(scope: HrScope, taskId: string, input: z.infer<typeof UpdateLifecycleTaskSchema>): Promise<unknown>;
}

export const AttendanceStatusSchema = z.enum(["present", "late", "half_day"]);
export const AttendanceRecordSchema = z.object({
  id: z.string().uuid(),
  staffProfileId: z.string().uuid(),
  workDate: z.string().date(),
  clockInAt: z.string().datetime(),
  clockOutAt: z.string().datetime().nullable(),
  status: AttendanceStatusSchema,
}).strict();
export const AttendanceListSchema = z.array(AttendanceRecordSchema).max(200);
export const AnnouncementSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(3).max(160),
  body: z.string().min(1).max(5000),
  divisionId: z.string().min(2).max(100).nullable(),
  publishedAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable(),
}).strict();
export const CreateAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(1).max(5000),
  divisionId: z.string().min(2).max(100).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
}).strict().refine((v) => !v.expiresAt || Date.parse(v.expiresAt) > Date.now(), {
  message: "Announcement expiry must be in the future", path: ["expiresAt"],
});
export const AnnouncementListSchema = z.array(AnnouncementSchema).max(100);

export const LifecycleTypeSchema = z.enum(["onboarding", "offboarding"]);
export const LifecycleStatusSchema = z.enum(["open", "in_progress", "completed", "cancelled"]);
export const LifecycleTaskStatusSchema = z.enum(["todo", "in_progress", "blocked", "done", "cancelled"]);
export const LifecycleTaskSchema = z.object({
  id: z.string().uuid(),
  caseId: z.string().uuid(),
  title: z.string().min(3).max(160),
  category: z.enum(["administration", "it_access", "equipment", "handover", "induction", "compliance"]),
  status: LifecycleTaskStatusSchema,
  assignedToUserId: z.string().uuid().nullable(),
  dueDate: z.string().date().nullable(),
  completedAt: z.string().datetime().nullable(),
}).strict();
export const LifecycleCaseSchema = z.object({
  id: z.string().uuid(),
  staffProfileId: z.string().uuid(),
  employeeCode: z.string(),
  employeeName: z.string(),
  divisionId: z.string(),
  type: LifecycleTypeSchema,
  status: LifecycleStatusSchema,
  targetDate: z.string().date().nullable(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  tasks: z.array(LifecycleTaskSchema).max(50),
}).strict();
export const LifecycleCaseListSchema = z.array(LifecycleCaseSchema).max(200);
export const CreateLifecycleCaseSchema = z.object({
  staffProfileId: z.string().uuid(),
  type: LifecycleTypeSchema,
  targetDate: z.string().date().nullable().optional(),
}).strict();
export const CreateLifecycleTaskSchema = z.object({
  title: z.string().trim().min(3).max(160),
  category: z.enum(["administration", "it_access", "equipment", "handover", "induction", "compliance"]),
  assignedToUserId: z.string().uuid().nullable().optional(),
  dueDate: z.string().date().nullable().optional(),
}).strict();
export const UpdateLifecycleTaskSchema = z.object({
  status: LifecycleTaskStatusSchema,
}).strict();
export interface LifecycleRepository {
  listLifecycleCases(scope: HrScope): Promise<unknown>;
  createLifecycleCase(scope: HrScope, input: z.infer<typeof CreateLifecycleCaseSchema>): Promise<unknown>;
  addLifecycleTask(scope: HrScope, caseId: string, input: z.infer<typeof CreateLifecycleTaskSchema>): Promise<unknown>;
  updateLifecycleTask(scope: HrScope, taskId: string, input: z.infer<typeof UpdateLifecycleTaskSchema>): Promise<unknown>;
}
