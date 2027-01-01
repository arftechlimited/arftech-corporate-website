import { randomUUID } from "node:crypto";
import type { SqlResult } from "../dashboard/postgres-overview-provider.js";
import type { ApprovalAccessScope, ApprovalRepository, ApprovalPolicyInput } from "./contracts.js";

export interface ApprovalTransaction {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<SqlResult<Row>>;
}
export interface ApprovalDatabase extends ApprovalTransaction {
  transaction<T>(work: (tx: ApprovalTransaction) => Promise<T>): Promise<T>;
}
interface UserRow { id: string }
interface ApprovalRow {
  id: string;
  approval_type: string;
  resource_type: string;
  resource_id: string;
  summary: string;
  amount: string | null;
  currency: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  requested_by_user_id: string;
  assigned_to_user_id: string | null;
  decision_note: string | null;
  decided_by_user_id: string | null;
  decided_at: Date | string | null;
  created_at: Date | string;
}
const APPROVER_ROLES = ["super_admin", "executive", "finance", "division_lead"] as const;
function amountMinor(value: string): bigint { const [whole, fraction] = value.split("."); return BigInt(whole!) * 100n + BigInt(fraction!); }
function matchingFinancialTier<T extends { max_amount: string }>(tiers: T[], amount: string): T | undefined { const requested=amountMinor(amount); return tiers.find(tier=>requested<=amountMinor(tier.max_amount)); }

function mapApproval(row: ApprovalRow) {
  return {
    id: row.id,
    approvalType: row.approval_type,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    summary: row.summary,
    amount: row.amount ?? null,
    currency: row.currency ?? null,
    status: row.status,
    requestedByUserId: row.requested_by_user_id,
    assignedToUserId: row.assigned_to_user_id,
    decisionNote: row.decision_note,
    decidedByUserId: row.decided_by_user_id,
    decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/**
 * Transactional approval persistence. The DB adapter must implement transaction()
 * with a real PostgreSQL transaction (BEGIN/COMMIT/ROLLBACK), not a query wrapper.
 */
export class PostgresApprovalRepository implements ApprovalRepository {
  constructor(
    private readonly db: ApprovalDatabase,
    private readonly uuid: () => string = randomUUID,
  ) {}


  async listPolicies(scope: ApprovalAccessScope) {
    const result = await this.db.query<{ approval_type:string; approver_roles:string[]; escalation_hours:number; active:boolean; updated_at:Date|string; limit_currency:string|null; max_amount:string|null; required_roles:string[]|null; financial_tiers:Array<{currency:string;maxAmount:string;requiredRoles:string[]}>|null }>(
      `SELECT p.approval_type,p.approver_roles,p.escalation_hours,p.active,p.updated_at,
        l.currency AS limit_currency,l.max_amount::text AS max_amount,l.required_roles,
        (SELECT json_agg(json_build_object('currency',t.currency,'maxAmount',t.max_amount::text,'requiredRoles',t.required_roles) ORDER BY t.tier_number)
         FROM approval_policy_financial_tiers t WHERE t.organisation_id=p.organisation_id AND t.approval_type=p.approval_type) AS financial_tiers
       FROM approval_policies p LEFT JOIN approval_policy_financial_limits l ON l.organisation_id=p.organisation_id AND l.approval_type=p.approval_type
       WHERE p.organisation_id=$1::uuid ORDER BY p.approval_type ASC`,[scope.organisationId]);
    return result.rows.map(row=>({approvalType:row.approval_type,approverRoles:row.approver_roles,escalationHours:row.escalation_hours,active:row.active,
      financialLimit:row.limit_currency?{currency:row.limit_currency.trim(),maxAmount:row.max_amount,requiredRoles:row.required_roles??[]}:null,
      financialTiers:row.financial_tiers??[],updatedAt:new Date(row.updated_at).toISOString()}));
  }
  async upsertPolicy(scope: ApprovalAccessScope, input: ApprovalPolicyInput) {
    if (!scope.roles.includes("super_admin")) throw new Error("approval_policy_admin_required");
    return this.db.transaction(async tx => {
      const actor = await tx.query<UserRow>(
        `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id = u.id
         JOIN user_roles r ON r.user_id = u.id AND r.role = 'super_admin'
         JOIN organisations o ON o.id = m.organisation_id
         WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2 AND u.is_active = true
           AND m.membership_status = 'active' AND o.status = 'active' FOR SHARE`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("active_super_admin_membership_required");
      const saved = await tx.query<{ approval_type: string; approver_roles: string[]; escalation_hours: number; active: boolean; updated_at: Date | string }>(
        `INSERT INTO approval_policies (id,organisation_id,approval_type,approver_roles,escalation_hours,active,created_by_user_id,updated_by_user_id)
         VALUES ($1::uuid,$2::uuid,$3,$4::text[],$5,$6,$7::uuid,$7::uuid)
         ON CONFLICT (organisation_id,approval_type) DO UPDATE SET approver_roles=EXCLUDED.approver_roles,
           escalation_hours=EXCLUDED.escalation_hours, active=EXCLUDED.active,
           updated_by_user_id=EXCLUDED.updated_by_user_id, updated_at=now()
         RETURNING approval_type,approver_roles,escalation_hours,active,updated_at`,
        [this.uuid(),scope.organisationId,input.approvalType,input.approverRoles,input.escalationHours,input.active,actorId],
      );
      await tx.query(
        `INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'approval.policy_updated','approval_policy',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,input.approvalType,this.uuid(),JSON.stringify(input)],
      );
      if (input.financialLimit && input.financialTiers) throw new Error("choose_one_financial_authority_format");
      if (input.financialTiers) {
        await tx.query(`DELETE FROM approval_policy_financial_tiers WHERE organisation_id=$1::uuid AND approval_type=$2`,[scope.organisationId,input.approvalType]);
        await tx.query(`DELETE FROM approval_policy_financial_limits WHERE organisation_id=$1::uuid AND approval_type=$2`,[scope.organisationId,input.approvalType]);
        for (const [index,tier] of input.financialTiers.tiers.entries()) {
          await tx.query(`INSERT INTO approval_policy_financial_tiers (id,organisation_id,approval_type,currency,tier_number,max_amount,required_roles,created_by_user_id,updated_by_user_id) VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6::numeric,$7::text[],$8::uuid,$8::uuid)`,
            [this.uuid(),scope.organisationId,input.approvalType,input.financialTiers.currency,index+1,tier.maxAmount,tier.requiredRoles,actorId]);
        }
      }
      if (input.financialLimit) {
        await tx.query(`DELETE FROM approval_policy_financial_tiers WHERE organisation_id=$1::uuid AND approval_type=$2`,[scope.organisationId,input.approvalType]);
        await tx.query(`INSERT INTO approval_policy_financial_limits (id,organisation_id,approval_type,currency,max_amount,required_roles,created_by_user_id,updated_by_user_id) VALUES ($1::uuid,$2::uuid,$3,$4,$5::numeric,$6::text[],$7::uuid,$7::uuid) ON CONFLICT (organisation_id,approval_type,currency) DO UPDATE SET max_amount=EXCLUDED.max_amount,required_roles=EXCLUDED.required_roles,updated_by_user_id=EXCLUDED.updated_by_user_id,updated_at=now()`,
          [this.uuid(),scope.organisationId,input.approvalType,input.financialLimit.currency,input.financialLimit.maxAmount,input.financialLimit.requiredRoles,actorId]);
      }
      if (input.stages) {
        await tx.query(`DELETE FROM approval_policy_stages WHERE organisation_id=$1::uuid AND approval_type=$2`,[scope.organisationId,input.approvalType]);
        for (const [index, stage] of input.stages.entries()) {
          await tx.query(`INSERT INTO approval_policy_stages (id,organisation_id,approval_type,stage_number,approver_roles,assigned_to_user_id) VALUES ($1::uuid,$2::uuid,$3,$4,$5::text[],$6::uuid)`,
            [this.uuid(),scope.organisationId,input.approvalType,index+1,stage.approverRoles,stage.assignedToUserId ?? null]);
        }
      }
      const row = saved.rows[0];
      if (!row) throw new Error("approval_policy_save_failed");
      return { approvalType: row.approval_type, approverRoles: row.approver_roles, escalationHours: row.escalation_hours, active: row.active, updatedAt: new Date(row.updated_at).toISOString() };
    });
  }

  async listHistory(scope: ApprovalAccessScope, approvalId: string) {
    const result = await this.db.query<{ id: string; event_type: string; actor_name: string | null; actor_email: string | null; note: string | null; metadata: Record<string, unknown>; created_at: Date | string }>(
      `SELECT h.id, h.event_type, u.display_name AS actor_name, u.email AS actor_email, h.note, h.metadata, h.created_at
       FROM approval_history h
       JOIN approvals a ON a.id = h.approval_id AND a.organisation_id = h.organisation_id
       LEFT JOIN platform_users u ON u.id = h.actor_user_id
       WHERE h.organisation_id = $1::uuid AND h.approval_id = $2::uuid
         AND EXISTS (SELECT 1 FROM organisation_memberships m JOIN platform_users actor ON actor.id = m.user_id JOIN organisations o ON o.id = m.organisation_id
           WHERE m.organisation_id = h.organisation_id AND actor.identity_subject = $3 AND actor.is_active = true AND m.membership_status = 'active' AND o.status = 'active')
         AND ($4::boolean = true OR a.requested_by_user_id = (SELECT id FROM platform_users WHERE identity_subject = $3 LIMIT 1) OR a.assigned_to_user_id = (SELECT id FROM platform_users WHERE identity_subject = $3 LIMIT 1))
       ORDER BY h.created_at ASC, h.id ASC LIMIT 200`,
      [scope.organisationId, approvalId, scope.actorSubject, scope.roles.some((role) => APPROVER_ROLES.includes(role as typeof APPROVER_ROLES[number]))],
    );
    return result.rows.map((row) => ({ id: row.id, eventType: row.event_type, actorName: row.actor_name, actorEmail: row.actor_email, note: row.note, metadata: row.metadata, createdAt: new Date(row.created_at).toISOString() }));
  }
  async list(scope: ApprovalAccessScope, filters: { status?: "pending" | "approved" | "rejected" | "cancelled" }) {
    const result = await this.db.query<ApprovalRow>(
      `SELECT a.id, a.approval_type, a.resource_type, a.resource_id, a.summary, a.amount::text AS amount, a.currency,
              a.status, a.requested_by_user_id, a.assigned_to_user_id,
              a.decision_note, a.decided_by_user_id, a.decided_at, a.created_at
       FROM approvals a
       JOIN organisations o ON o.id = a.organisation_id AND o.status = 'active'
       JOIN organisation_memberships m ON m.organisation_id = a.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       WHERE a.organisation_id = $1::uuid
         AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::text IS NULL OR a.status = $3)
         AND (
           $4::boolean = true
           OR a.requested_by_user_id = u.id
           OR a.assigned_to_user_id = u.id
         )
       ORDER BY a.created_at DESC
       LIMIT 200`,
      [scope.organisationId, scope.actorSubject, filters.status ?? null,
        scope.roles.some((role) => APPROVER_ROLES.includes(role as typeof APPROVER_ROLES[number]))],
    );
    return result.rows.map(mapApproval);
  }

  async create(scope: ApprovalAccessScope, input: {
    approvalType: string; resourceType: string; resourceId: string; summary: string; amount?: string; currency?: string; assignedToUserId?: string | null;
  }) {
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<UserRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id = u.id
         JOIN organisations o ON o.id = m.organisation_id
         WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
           AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'
         FOR SHARE`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("active_organisation_membership_required");

      // Generic approvals do not persist or verify the immutable ID Finder grant proposal digest.
      // Fail closed until the dedicated proposal-backed submission path is used.
      if (input.approvalType === "idfinder_staff_grant") {
        throw new Error("idfinder_grant_proposal_required");
      }

      if (input.assignedToUserId) {
        const assignee = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id = u.id
           JOIN user_roles r ON r.user_id = u.id
           WHERE m.organisation_id = $1::uuid AND m.user_id = $2::uuid
             AND m.membership_status = 'active' AND u.is_active = true
             AND r.role = ANY($3::text[])
           LIMIT 1`,
          [scope.organisationId, input.assignedToUserId, [...APPROVER_ROLES]],
        );
        if (!assignee.rows[0]) throw new Error("assignee_not_an_active_approver");
      }

      const id = this.uuid();
      const configuredStages = await tx.query<{ stage_number: number; approver_roles: string[]; assigned_to_user_id: string | null }>(
        `SELECT s.stage_number,s.approver_roles,s.assigned_to_user_id FROM approval_policy_stages s
         JOIN approval_policies p ON p.organisation_id=s.organisation_id AND p.approval_type=s.approval_type AND p.active=true
         WHERE s.organisation_id=$1::uuid AND s.approval_type=$2 ORDER BY s.stage_number`,[scope.organisationId,input.approvalType]);
      const configuredFinancialTiers = await tx.query<{currency:string;max_amount:string;required_roles:string[]}>(`SELECT currency,max_amount::text AS max_amount,required_roles FROM approval_policy_financial_tiers WHERE organisation_id=$1::uuid AND approval_type=$2 ORDER BY currency,max_amount`,[scope.organisationId,input.approvalType]);
      const configuredFinancialLimits = await tx.query<{currency:string;max_amount:string}>(`SELECT currency,max_amount::text AS max_amount FROM approval_policy_financial_limits WHERE organisation_id=$1::uuid AND approval_type=$2`,[scope.organisationId,input.approvalType]);
      if (configuredFinancialTiers.rows.length || configuredFinancialLimits.rows.length) {
        if (!input.amount || !input.currency) throw new Error("approval_amount_required");
        if (configuredFinancialTiers.rows.length) {
          const tiers=configuredFinancialTiers.rows.filter(tier=>tier.currency.trim()===input.currency);
          if (!tiers.length) throw new Error("approval_financial_policy_missing");
          if (!matchingFinancialTier(tiers,input.amount)) throw new Error("approval_amount_exceeds_authority_limit");
        } else {
          const currencyLimit=configuredFinancialLimits.rows.find(limit=>limit.currency.trim()===input.currency);
          if (!currencyLimit) throw new Error("approval_financial_policy_missing");
          if (amountMinor(input.amount)>amountMinor(currencyLimit.max_amount)) throw new Error("approval_amount_exceeds_authority_limit");
        }
      }
      if (input.approvalType === "idfinder_staff_grant") {
        const validTwoPersonStages = configuredStages.rows.length === 2
          && configuredStages.rows[0]?.stage_number === 1
          && configuredStages.rows[1]?.stage_number === 2
          && configuredStages.rows.every((stage) => stage.approver_roles.includes("super_admin"));
        if (!validTwoPersonStages) {
          throw new Error("idfinder_grant_requires_two_super_admin_stages");
        }
      }
      const stageDefinitions = configuredStages.rows.length ? configuredStages.rows :
        [{stage_number:1,approver_roles:[...APPROVER_ROLES],assigned_to_user_id:input.assignedToUserId ?? null}];
      const inserted = await tx.query<ApprovalRow>(
        `INSERT INTO approvals
          (id, organisation_id, requested_by_user_id, assigned_to_user_id,
           approval_type, resource_type, resource_id, summary, amount, currency)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8, $9::numeric, $10)
         RETURNING id, approval_type, resource_type, resource_id, summary, amount::text AS amount, currency, status,
           requested_by_user_id, assigned_to_user_id, decision_note, decided_by_user_id,
           decided_at, created_at`,
        [id, scope.organisationId, actorId, input.assignedToUserId ?? null,
          input.approvalType, input.resourceType, input.resourceId, input.summary, input.amount ?? null, input.currency ?? null],
      );
      for (const stage of stageDefinitions) {
        if (stage.assigned_to_user_id) {
          const eligible = await tx.query<{id:string}>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id JOIN user_roles r ON r.user_id=u.id WHERE m.organisation_id=$1::uuid AND m.user_id=$2::uuid AND m.membership_status='active' AND u.is_active=true AND r.role=ANY($3::text[]) LIMIT 1`,[scope.organisationId,stage.assigned_to_user_id,stage.approver_roles]);
          if (!eligible.rows[0]) throw new Error('approval_stage_assignee_not_eligible');
        }
        await tx.query(`INSERT INTO approval_stages (id,organisation_id,approval_id,stage_number,approver_roles,assigned_to_user_id) VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::text[],$6::uuid)`,
          [this.uuid(),scope.organisationId,id,stage.stage_number,stage.approver_roles,stage.assigned_to_user_id]);
      }
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'approval.submitted', 'approval', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, id, this.uuid(),
          JSON.stringify({ approvalType: input.approvalType, resourceType: input.resourceType })],
      );
      await tx.query(
        `INSERT INTO approval_history (id, organisation_id, approval_id, event_type, actor_user_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'submitted', $4::uuid, $5::jsonb)`,
        [this.uuid(), scope.organisationId, id, actorId, JSON.stringify({ approvalType: input.approvalType, resourceType: input.resourceType })],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("approval_insert_returned_no_row");
      if (input.assignedToUserId && input.assignedToUserId !== actorId) {
        await tx.query(
          `INSERT INTO user_notifications
            (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'approval_requested','Approval requires your review',$4,'approval',$5::uuid,$6)`,
          [this.uuid(),scope.organisationId,input.assignedToUserId,input.summary,id,
            `approval-requested:${id}:${this.uuid()}`],
        );
      }
      return mapApproval(row);
    });
  }

  async decide(scope: ApprovalAccessScope, approvalId: string, input: { decision: "approved" | "rejected"; note: string }) {
    if (!scope.roles.some((role) => APPROVER_ROLES.includes(role as typeof APPROVER_ROLES[number]))) {
      throw new Error("approval_decision_role_required");
    }
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<UserRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id = u.id
         JOIN organisations o ON o.id = m.organisation_id
         WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
           AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'
         FOR SHARE`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("active_organisation_membership_required");

      const locked = await tx.query<ApprovalRow>(
        `SELECT id, approval_type, resource_type, resource_id, summary, amount::text AS amount, currency, status,
                requested_by_user_id, assigned_to_user_id, decision_note,
                decided_by_user_id, decided_at, created_at
         FROM approvals
         WHERE id = $1::uuid AND organisation_id = $2::uuid
         FOR UPDATE`,
        [approvalId, scope.organisationId],
      );
      const pending = locked.rows[0];
      if (!pending || pending.status !== "pending"
          || pending.requested_by_user_id === actorId) {
        return null;
      }

      // A two-stage generic approval is not a verified grant. Until the dedicated
      // proposal-backed decision path rechecks the stored digest, never decide one here.
      if (pending.approval_type === "idfinder_staff_grant") {
        throw new Error("idfinder_grant_proposal_required");
      }


      const policy = await tx.query<{ approver_roles: string[]; active: boolean }>(
        `SELECT approver_roles, active FROM approval_policies WHERE organisation_id = $1::uuid AND approval_type = $2 FOR SHARE`,
        [scope.organisationId, pending.approval_type],
      );
      const configuredPolicy = policy.rows[0];
      if (configuredPolicy && (!configuredPolicy.active || !scope.roles.some(role => configuredPolicy.approver_roles.includes(role)))) {
        throw new Error("approval_policy_role_required");
      }

      const stageResult = await tx.query<{ id: string; stage_number: number; approver_roles: string[]; assigned_to_user_id: string | null }>(
        `SELECT id,stage_number,approver_roles,assigned_to_user_id FROM approval_stages
         WHERE organisation_id=$1::uuid AND approval_id=$2::uuid AND decided_at IS NULL
         ORDER BY stage_number ASC LIMIT 1 FOR UPDATE`,[scope.organisationId,approvalId]);
      const activeStage = stageResult.rows[0];
      // ID Finder grants require two independently authenticated Super Admins.
      // Keep this domain invariant scoped so existing approval workflows retain
      // their current role and staged-approval behaviour.
      if (pending.approval_type === "idfinder_staff_grant") {
        if (!scope.roles.includes("super_admin")) {
          throw new Error("idfinder_grant_super_admin_required");
        }
        const grantStages = await tx.query<{ stage_number: number; approver_roles: string[] }>(
          `SELECT stage_number,approver_roles FROM approval_stages
           WHERE organisation_id=$1::uuid AND approval_id=$2::uuid
           ORDER BY stage_number ASC`,
          [scope.organisationId, approvalId],
        );
        if (grantStages.rows.length !== 2
            || grantStages.rows[0]?.stage_number !== 1
            || grantStages.rows[1]?.stage_number !== 2
            || grantStages.rows.some((stage) => !stage.approver_roles.includes("super_admin"))
            || !activeStage
            || (activeStage.stage_number !== 1 && activeStage.stage_number !== 2)) {
          throw new Error("idfinder_grant_requires_two_super_admin_stages");
        }
        if (activeStage.stage_number === 2) {
          const priorDecision = await tx.query<{ decided_by_user_id: string | null }>(
            `SELECT decided_by_user_id
             FROM approval_stages
             WHERE organisation_id = $1::uuid AND approval_id = $2::uuid
               AND stage_number < $3 AND decision = 'approved'
             ORDER BY stage_number DESC LIMIT 1`,
            [scope.organisationId, approvalId, activeStage.stage_number],
          );
          const firstApproverId = priorDecision.rows[0]?.decided_by_user_id;
          if (!firstApproverId || firstApproverId === actorId) {
            throw new Error("idfinder_grant_requires_two_distinct_super_admins");
          }
        }
      }
      const financialTiers = await tx.query<{currency:string;max_amount:string;required_roles:string[]}>(`SELECT currency,max_amount::text AS max_amount,required_roles FROM approval_policy_financial_tiers WHERE organisation_id=$1::uuid AND approval_type=$2 ORDER BY currency,max_amount`,
        [scope.organisationId,pending.approval_type]);
      const financialLimits = await tx.query<{currency:string;max_amount:string;required_roles:string[]}>(`SELECT currency,max_amount::text AS max_amount,required_roles FROM approval_policy_financial_limits WHERE organisation_id=$1::uuid AND approval_type=$2`,
        [scope.organisationId,pending.approval_type]);
      if (financialTiers.rows.length || financialLimits.rows.length) {
        if (!pending.amount || !pending.currency) throw new Error("approval_amount_required");
        if (financialTiers.rows.length) {
          const tiers=financialTiers.rows.filter(tier=>tier.currency.trim()===pending.currency);
          if (!tiers.length) throw new Error("approval_financial_policy_missing");
          const tier=matchingFinancialTier(tiers,pending.amount);
          if (!tier) throw new Error("approval_amount_exceeds_authority_limit");
          if (!scope.roles.some(role=>tier.required_roles.includes(role))) throw new Error("approval_financial_authority_required");
        } else {
          const financialLimit=financialLimits.rows.find(limit=>limit.currency.trim()===pending.currency);
          if (!financialLimit) throw new Error("approval_financial_policy_missing");
          if (amountMinor(pending.amount)>amountMinor(financialLimit.max_amount)) throw new Error("approval_amount_exceeds_authority_limit");
          if (!scope.roles.some(role=>financialLimit.required_roles.includes(role))) throw new Error("approval_financial_authority_required");
        }
      }
      if (!activeStage && pending.assigned_to_user_id && pending.assigned_to_user_id !== actorId) return null;
      if (activeStage) {
        if (!scope.roles.some(role => activeStage.approver_roles.includes(role)) ||
            (activeStage.assigned_to_user_id && activeStage.assigned_to_user_id !== actorId)) throw new Error('approval_stage_authority_required');
        await tx.query(`UPDATE approval_stages SET decision=$1,note=$2,decided_by_user_id=$3::uuid,decided_at=now() WHERE id=$4::uuid AND organisation_id=$5::uuid AND decided_at IS NULL`,
          [input.decision,input.note,actorId,activeStage.id,scope.organisationId]);
        if (input.decision === 'approved') {
          const nextStage = await tx.query<{stage_number:number}>(`SELECT stage_number FROM approval_stages WHERE organisation_id=$1::uuid AND approval_id=$2::uuid AND stage_number>$3 ORDER BY stage_number LIMIT 1`,[scope.organisationId,approvalId,activeStage.stage_number]);
          if (nextStage.rows[0]) {
            await tx.query(`INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata) VALUES ($1::uuid,$2::uuid,$3::uuid,'stage_approved',$4::uuid,$5,$6::jsonb)`,
              [this.uuid(),scope.organisationId,approvalId,actorId,input.note,JSON.stringify({completedStage:activeStage.stage_number,nextStage:nextStage.rows[0].stage_number})]);
            await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata) VALUES ($1::uuid,$2::uuid,$3::uuid,'approval.stage_approved','approval',$4,'success',$5,$6::jsonb)`,
              [this.uuid(),scope.organisationId,actorId,approvalId,this.uuid(),JSON.stringify({completedStage:activeStage.stage_number,nextStage:nextStage.rows[0].stage_number})]);
            const pendingResult = await tx.query<ApprovalRow>(
              `SELECT id,approval_type,resource_type,resource_id,summary,amount::text AS amount,currency,status,requested_by_user_id,assigned_to_user_id,decision_note,decided_by_user_id,decided_at,created_at FROM approvals WHERE id=$1::uuid AND organisation_id=$2::uuid`,[approvalId,scope.organisationId]);
            return pendingResult.rows[0] ? {...mapApproval(pendingResult.rows[0]),currentStage:nextStage.rows[0].stage_number} : null;
          }
        }
      }
      const updated = await tx.query<ApprovalRow>(
        `UPDATE approvals SET status = $1, decision_note = $2,
           decided_by_user_id = $3::uuid, decided_at = now(), updated_at = now()
         WHERE id = $4::uuid AND organisation_id = $5::uuid AND status = 'pending'
         RETURNING id, approval_type, resource_type, resource_id, summary, amount::text AS amount, currency, status,
           requested_by_user_id, assigned_to_user_id, decision_note, decided_by_user_id,
           decided_at, created_at`,
        [input.decision, input.note, actorId, approvalId, scope.organisationId],
      );
      const row = updated.rows[0];
      if (!row) return null;

      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'approval', $5, 'success', $6, $7::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, `approval.${input.decision}`,
          approvalId, this.uuid(), JSON.stringify({ note: input.note })],
      );
      await tx.query(
        `INSERT INTO approval_history (id, organisation_id, approval_id, event_type, actor_user_id, note, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6, $7::jsonb)`,
        [this.uuid(), scope.organisationId, approvalId, input.decision, actorId, input.note, JSON.stringify({ assignedToUserId: pending.assigned_to_user_id })],
      );
      // Keep the originating procurement record in step with the terminal approval decision.
      // This runs in the same transaction, so a failed sync rolls back the approval decision too.
      if (pending.resource_type === "purchase_requisition") {
        const requisition = await tx.query<{ id: string }>(
          `UPDATE purchase_requisitions
           SET status = $1
           WHERE organisation_id = $2::uuid AND id = $3::uuid
             AND approval_id = $4::uuid AND status = 'submitted'
           RETURNING id`,
          [input.decision, scope.organisationId, pending.resource_id, approvalId],
        );
        if (!requisition.rows[0]) throw new Error("purchase_requisition_sync_failed");
        await tx.query(
          `INSERT INTO audit_events
            (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'purchase_requisition', $5, 'success', $6, $7::jsonb)`,
          [this.uuid(), scope.organisationId, actorId, `procurement.requisition_${input.decision}`,
            pending.resource_id, this.uuid(), JSON.stringify({ approvalId, note: input.note })],
        );
      }
      if (pending.requested_by_user_id !== actorId) {
        await tx.query(
          `INSERT INTO user_notifications
            (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'approval_decided','Your approval request was decided',$4,'approval',$5::uuid,$6)`,
          [this.uuid(),scope.organisationId,pending.requested_by_user_id,
            `Your request was ${input.decision}.`,approvalId,`approval-decision:${approvalId}:${input.decision}`],
        );
      }
      return mapApproval(row);
    });
  }
}
