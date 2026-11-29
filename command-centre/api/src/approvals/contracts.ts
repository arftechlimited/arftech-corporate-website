import { z } from "zod";

export const ApprovalStatusSchema = z.enum(["pending", "approved", "rejected", "cancelled"]);
export const ApprovalDecisionSchema = z.enum(["approved", "rejected"]);
export const ApprovalSchema = z.object({
  id: z.string().uuid(),
  approvalType: z.string().min(2).max(80),
  resourceType: z.string().min(2).max(80),
  resourceId: z.string().min(1).max(160),
  summary: z.string().min(3).max(500),
  status: ApprovalStatusSchema,
  requestedByUserId: z.string().uuid(),
  assignedToUserId: z.string().uuid().nullable(),
  decisionNote: z.string().max(2000).nullable(),
  decidedByUserId: z.string().uuid().nullable(),
  decidedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});
export const CreateApprovalSchema = z.object({
  approvalType: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9 _-]+$/),
  resourceType: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9 _-]+$/),
  resourceId: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(3).max(500),
  assignedToUserId: z.string().uuid().nullable().optional(),
});
export const DecideApprovalSchema = z.object({
  decision: ApprovalDecisionSchema,
  note: z.string().trim().min(3).max(2000),
});
export const ApprovalListSchema = z.array(ApprovalSchema).max(200);

export interface ApprovalAccessScope {
  organisationId: string;
  actorSubject: string;
  roles: readonly string[];
}
export interface ApprovalRepository {
  listHistory(scope: ApprovalAccessScope, approvalId: string): Promise<unknown>;
  listPolicies?(scope: ApprovalAccessScope): Promise<unknown>;
  upsertPolicy?(scope: ApprovalAccessScope, input: ApprovalPolicyInput): Promise<unknown>;
  list(scope: ApprovalAccessScope, filters: { status?: z.infer<typeof ApprovalStatusSchema> }): Promise<unknown>;
  create(scope: ApprovalAccessScope, input: z.infer<typeof CreateApprovalSchema>): Promise<unknown>;
  decide(scope: ApprovalAccessScope, approvalId: string, input: z.infer<typeof DecideApprovalSchema>): Promise<unknown>;
}

export const ApprovalPolicyRolesSchema = z.array(z.enum(["super_admin", "executive", "finance", "division_lead"])).min(1).max(4).refine((roles) => new Set(roles).size === roles.length);
export const ApprovalPolicyInputSchema = z.object({
  approvalType: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9 _-]+$/),
  approverRoles: ApprovalPolicyRolesSchema,
  escalationHours: z.number().int().min(1).max(720),
  active: z.boolean(),
  stages: z.array(z.object({ approverRoles: ApprovalPolicyRolesSchema, assignedToUserId: z.string().uuid().nullable().optional() })).min(1).max(8).optional(),
});
export interface ApprovalPolicyInput {
  approvalType: string; approverRoles: string[]; escalationHours: number; active: boolean;
  stages?: Array<{ approverRoles: string[]; assignedToUserId?: string | null }>;
}
