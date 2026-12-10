import { randomUUID } from "node:crypto";
import type { SqlClient } from "../dashboard/postgres-overview-provider.js";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { FinanceRepository, FinanceScope } from "./contracts.js";

interface UserRow { id: string }
interface SupplierRow { id: string; name: string; email: string | null; phone: string | null; status: "active" | "inactive"; created_at: Date | string }
interface RequisitionRow {
  id: string; reference_code: string; division_id: string; supplier_id: string | null;
  title: string; justification: string; amount: string | number; currency: string;
  status: "draft" | "submitted" | "approved" | "rejected" | "cancelled";
  requested_by_user_id: string; approval_id: string | null; created_at: Date | string;
}
interface BudgetRow {
  id: string; division_id: string; fiscal_year: number; currency: string;
  allocated_amount: string | number; committed_amount: string | number; spent_amount: string | number;
}
const amount = (value: string | number) => typeof value === "number" ? value.toFixed(2) : String(value);
const mapSupplier = (r: SupplierRow) => ({
  id: r.id, name: r.name, email: r.email, phone: r.phone, status: r.status,
  createdAt: new Date(r.created_at).toISOString(),
});
const mapRequisition = (r: RequisitionRow) => ({
  id: r.id, referenceCode: r.reference_code, divisionId: r.division_id,
  supplierId: r.supplier_id, title: r.title, justification: r.justification,
  amount: amount(r.amount), currency: r.currency, status: r.status,
  requestedByUserId: r.requested_by_user_id, approvalId: r.approval_id,
  createdAt: new Date(r.created_at).toISOString(),
});
const mapBudget = (r: BudgetRow) => ({
  id: r.id, divisionId: r.division_id, fiscalYear: r.fiscal_year, currency: r.currency,
  allocatedAmount: amount(r.allocated_amount), committedAmount: amount(r.committed_amount),
  spentAmount: amount(r.spent_amount),
});

async function actorId(tx: ApprovalTransaction, scope: FinanceScope) {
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
function divisionPredicate(scope: FinanceScope) {
  return scope.organisationWide ? { sql: "true", values: [] as unknown[] } : { sql: "division_id = ANY($3::text[])", values: [scope.divisionIds] };
}

/** Tenant-scoped PostgreSQL finance repository. Uses decimal strings at the API boundary. */
export class PostgresFinanceRepository implements FinanceRepository {
  constructor(private readonly db: ApprovalDatabase & SqlClient, private readonly uuid: () => string = randomUUID) {}

  async listSuppliers(scope: FinanceScope) {
    const membership = await this.db.query<UserRow>(
      `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id = u.id
       JOIN organisations o ON o.id = m.organisation_id
       WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
         AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'`,
      [scope.organisationId, scope.actorSubject],
    );
    if (!membership.rows[0]) throw new Error("active_organisation_membership_required");
    const result = await this.db.query<SupplierRow>(
      `SELECT id, name, email, phone, status, created_at FROM suppliers
       WHERE organisation_id = $1::uuid ORDER BY name LIMIT 500`,
      [scope.organisationId],
    );
    return result.rows.map(mapSupplier);
  }

  async createSupplier(scope: FinanceScope, input: { name: string; email?: string | null; phone?: string | null }) {
    return this.db.transaction(async (tx) => {
      const userId = await actorId(tx, scope);
      const result = await tx.query<SupplierRow>(
        `INSERT INTO suppliers (id, organisation_id, name, email, phone, created_by_user_id)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid)
         RETURNING id, name, email, phone, status, created_at`,
        [this.uuid(), scope.organisationId, input.name, input.email ?? null, input.phone ?? null, userId],
      );
      if (!result.rows[0]) throw new Error("supplier_insert_returned_no_row");
      return mapSupplier(result.rows[0]);
    });
  }

  async listRequisitions(scope: FinanceScope, filters: { status?: "draft" | "submitted" | "approved" | "rejected" | "cancelled"; divisionId?: string }) {
    const result = await this.db.query<RequisitionRow>(
      `SELECT r.id, r.reference_code, r.division_id, r.supplier_id, r.title, r.justification,
              r.amount, r.currency, r.status, r.requested_by_user_id, r.approval_id, r.created_at
       FROM purchase_requisitions r
       JOIN organisations o ON o.id = r.organisation_id AND o.status = 'active'
       JOIN organisation_memberships m ON m.organisation_id = r.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       WHERE r.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::text IS NULL OR r.status = $3)
         AND ($4::text IS NULL OR r.division_id = $4)
         AND ($5::boolean = true OR r.division_id = ANY($6::text[]))
       ORDER BY r.created_at DESC LIMIT 200`,
      [scope.organisationId, scope.actorSubject, filters.status ?? null, filters.divisionId ?? null,
        scope.organisationWide, scope.divisionIds],
    );
    return result.rows.map(mapRequisition);
  }

  async createRequisition(scope: FinanceScope, input: {
    referenceCode: string; divisionId: string; supplierId?: string | null;
    title: string; justification: string; amount: string; currency: string;
  }) {
    if (!scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) {
      throw new Error("division_scope_denied");
    }
    return this.db.transaction(async (tx) => {
      const userId = await actorId(tx, scope);
      const requisitionId = this.uuid();
      const approvalId = this.uuid();
      const approvalReference = input.referenceCode;
      await tx.query(
        `INSERT INTO approvals
          (id, organisation_id, requested_by_user_id, approval_type, resource_type, resource_id, summary, amount, currency)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'procurement', 'purchase_requisition', $4, $5, $6::numeric, $7)`,
        [approvalId, scope.organisationId, userId, requisitionId,
          `Purchase requisition ${approvalReference}: ${input.title}`, input.amount, input.currency],
      );
      const configuredStages = await tx.query<{ stage_number: number; approver_roles: string[]; assigned_to_user_id: string | null }>(
        `SELECT s.stage_number, s.approver_roles, s.assigned_to_user_id
         FROM approval_policy_stages s
         JOIN approval_policies p
           ON p.organisation_id = s.organisation_id
          AND p.approval_type = s.approval_type
          AND p.active = true
         WHERE s.organisation_id = $1::uuid AND s.approval_type = 'procurement'
         ORDER BY s.stage_number`,
        [scope.organisationId],
      );
      const stageDefinitions = configuredStages.rows.length ? configuredStages.rows :
        [{ stage_number: 1, approver_roles: ["super_admin", "executive", "finance", "division_lead"], assigned_to_user_id: null }];
      for (const stage of stageDefinitions) {
        if (stage.assigned_to_user_id) {
          const eligible = await tx.query<{ id: string }>(
            `SELECT u.id FROM platform_users u
             JOIN organisation_memberships m ON m.user_id = u.id
             JOIN user_roles r ON r.user_id = u.id
             WHERE m.organisation_id = $1::uuid AND m.user_id = $2::uuid
               AND m.membership_status = 'active' AND u.is_active = true
               AND r.role = ANY($3::text[]) LIMIT 1`,
            [scope.organisationId, stage.assigned_to_user_id, stage.approver_roles],
          );
          if (!eligible.rows[0]) throw new Error("approval_stage_assignee_not_eligible");
        }
        await tx.query(
          `INSERT INTO approval_stages
            (id, organisation_id, approval_id, stage_number, approver_roles, assigned_to_user_id)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::text[], $6::uuid)`,
          [this.uuid(), scope.organisationId, approvalId, stage.stage_number,
            stage.approver_roles, stage.assigned_to_user_id],
        );
      }
      const inserted = await tx.query<RequisitionRow>(
        `INSERT INTO purchase_requisitions
          (id, organisation_id, reference_code, division_id, supplier_id, title, justification,
           amount, currency, status, requested_by_user_id, approval_id)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6, $7, $8::numeric, $9, 'submitted', $10::uuid, $11::uuid)
         RETURNING id, reference_code, division_id, supplier_id, title, justification, amount,
           currency, status, requested_by_user_id, approval_id, created_at`,
        [requisitionId, scope.organisationId, input.referenceCode, input.divisionId,
          input.supplierId ?? null, input.title, input.justification, input.amount,
          input.currency, userId, approvalId],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'procurement.requisition_submitted',
           'purchase_requisition', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, userId, requisitionId, this.uuid(),
          JSON.stringify({ referenceCode: input.referenceCode, currency: input.currency })],
      );
      if (!inserted.rows[0]) throw new Error("requisition_insert_returned_no_row");
      return mapRequisition(inserted.rows[0]);
    });
  }


  async createBudget(scope: FinanceScope, input: {
    divisionId: string; fiscalYear: number; currency: string; allocatedAmount: string;
  }) {
    if (!scope.roles.some((role) => ["super_admin", "executive", "finance"].includes(role))) {
      throw new Error("budget_allocation_role_required");
    }
    return this.db.transaction(async (tx) => {
      const userId = await actorId(tx, scope);
      const result = await tx.query<BudgetRow>(
        `INSERT INTO finance_budgets
          (id, organisation_id, division_id, fiscal_year, currency, allocated_amount, created_by_user_id)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::numeric, $7::uuid)
         RETURNING id, division_id, fiscal_year, currency, allocated_amount, committed_amount, spent_amount`,
        [this.uuid(), scope.organisationId, input.divisionId, input.fiscalYear,
          input.currency, input.allocatedAmount, userId],
      );
      if (!result.rows[0]) throw new Error("budget_insert_returned_no_row");
      return mapBudget(result.rows[0]);
    });
  }

  async listBudgets(scope: FinanceScope, filters: { fiscalYear?: number }) {
    const result = await this.db.query<BudgetRow>(
      `SELECT b.id, b.division_id, b.fiscal_year, b.currency, b.allocated_amount, b.committed_amount, b.spent_amount
       FROM finance_budgets b
       JOIN organisations o ON o.id = b.organisation_id AND o.status = 'active'
       JOIN organisation_memberships m ON m.organisation_id = b.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       WHERE b.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::int IS NULL OR b.fiscal_year = $3)
         AND ($4::boolean = true OR b.division_id = ANY($5::text[]))
       ORDER BY b.fiscal_year DESC, b.division_id`,
      [scope.organisationId, scope.actorSubject, filters.fiscalYear ?? null,
        scope.organisationWide, scope.divisionIds],
    );
    return result.rows.map(mapBudget);
  }

  async getSummary(scope: FinanceScope, currency: string) {
    const result = await this.db.query<{ pending_requisitions: number; approved_commitments: string | number; recorded_spend: string | number }>(
      `SELECT
        (SELECT count(*)::int FROM purchase_requisitions r
          WHERE r.organisation_id = $1::uuid AND r.currency = $3 AND r.status = 'submitted') AS pending_requisitions,
        (SELECT COALESCE(sum(r.amount), 0)::numeric(14,2) FROM purchase_requisitions r
          WHERE r.organisation_id = $1::uuid AND r.currency = $3 AND r.status = 'approved') AS approved_commitments,
        (SELECT COALESCE(sum(e.amount), 0)::numeric(14,2) FROM expenses e
          WHERE e.organisation_id = $1::uuid AND e.currency = $3 AND e.status = 'paid') AS recorded_spend
       FROM organisations o
       JOIN organisation_memberships m ON m.organisation_id = o.id
       JOIN platform_users u ON u.id = m.user_id
       WHERE o.id = $1::uuid AND o.status = 'active' AND u.identity_subject = $2
         AND u.is_active = true AND m.membership_status = 'active'
       LIMIT 1`,
      [scope.organisationId, scope.actorSubject, currency],
    );
    const row = result.rows[0];
    if (!row) throw new Error("active_organisation_membership_required");
    return {
      currency, pendingRequisitions: row.pending_requisitions,
      approvedCommitments: amount(row.approved_commitments),
      recordedSpend: amount(row.recorded_spend),
    };
  }
}
