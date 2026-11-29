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
}
