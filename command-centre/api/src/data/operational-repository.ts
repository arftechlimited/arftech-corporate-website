export type TaskStatus = "todo" | "in_progress" | "blocked" | "done" | "cancelled";
export type TaskPriority = "low" | "normal" | "high" | "urgent";
export type EnquiryStatus = "new" | "qualified" | "proposal" | "won" | "lost" | "closed";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "cancelled";

/**
 * Every repository operation is explicitly tenant-scoped.
 * Implementations must enforce active membership and division/project scope
 * in SQL, not by filtering records after retrieval.
 */
export interface TenantQuery {
  organisationId: string;
  actorSubject: string;
  allowedDivisionIds: readonly string[];
  organisationWide: boolean;
}

export interface TaskRecord {
  id: string;
  divisionId: string;
  projectId: string | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeUserId: string | null;
  dueAt: string | null;
  completedAt: string | null;
}

export interface EnquiryRecord {
  id: string;
  divisionId: string | null;
  referenceCode: string;
  subject: string;
  status: EnquiryStatus;
  ownerUserId: string | null;
  nextActionAt: string | null;
}

export interface ApprovalRecord {
  id: string;
  approvalType: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  status: ApprovalStatus;
  assignedToUserId: string | null;
  createdAt: string;
}

export interface OperationalRepository {
  listTasks(scope: TenantQuery, limit: number): Promise<readonly TaskRecord[]>;
  listEnquiries(scope: TenantQuery, limit: number): Promise<readonly EnquiryRecord[]>;
  listPendingApprovals(scope: TenantQuery, limit: number): Promise<readonly ApprovalRecord[]>;
}
