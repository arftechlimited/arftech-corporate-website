import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import { createIdFinderGrantProposalSha256, type IdFinderGrantProposal } from "./grant-proposal-digest.js";
import { createIdFinderPersistedGrantSha256 } from "./grant-approval-capability.js";

export interface IdFinderGrantProposalScope {
  organisationId: string;
  actorSubject: string;
  roles: readonly string[];
}
export interface CreateIdFinderGrantProposalInput {
  grant: IdFinderGrantProposal;
  summary: string;
}
export interface IdFinderGrantProposalRecord {
  proposalId: string;
  approvalId: string;
  digest: string;
  status: string;
}
interface ActorRow { id: string }
interface StagePolicyRow { stage_number: number; approver_roles: string[]; assigned_to_user_id: string | null }

export class PostgresIdFinderGrantProposalRepository {
  constructor(
    private readonly db: ApprovalDatabase,
    private readonly uuid: () => string = randomUUID,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(scope: IdFinderGrantProposalScope, input: CreateIdFinderGrantProposalInput): Promise<IdFinderGrantProposalRecord> {
    if (!scope.roles.includes("super_admin")) throw new Error("idfinder_grant_proposal_super_admin_required");
    if (!input || typeof input.summary !== "string" || input.summary.trim().length < 3 || input.summary.trim().length > 500) {
      throw new Error("idfinder_grant_proposal_summary_invalid");
    }
    const proposalId = this.uuid();
    const approvalId = this.uuid();
    const digest = createIdFinderGrantProposalSha256({
      proposalId, organisationId: scope.organisationId, grant: input.grant,
    });
    const expiry = new Date(input.grant.expiresAt);
    if (expiry <= this.now()) throw new Error("idfinder_grant_proposal_expired");

    return this.db.transaction(async (tx) => {
      const actor = await tx.query<ActorRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o,r`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("idfinder_grant_proposal_active_super_admin_required");

      const policy = await tx.query<StagePolicyRow>(
        `SELECT s.stage_number,s.approver_roles,s.assigned_to_user_id
         FROM approval_policy_stages s
         JOIN approval_policies p ON p.organisation_id=s.organisation_id
           AND p.approval_type=s.approval_type AND p.active=true
         WHERE s.organisation_id=$1::uuid AND s.approval_type='idfinder_staff_grant'
         ORDER BY s.stage_number FOR SHARE OF s,p`,
        [scope.organisationId],
      );
      if (policy.rows.length !== 2 || policy.rows.some((stage, index) =>
        stage.stage_number !== index + 1 || stage.approver_roles.length !== 1 ||
        stage.approver_roles[0] !== "super_admin")) {
        throw new Error("idfinder_grant_requires_two_super_admin_stages");
      }
      if (policy.rows.some((stage) => stage.assigned_to_user_id === actorId)) {
        throw new Error("idfinder_grant_requester_cannot_be_assigned_approver");
      }
      const assignedApprovers = policy.rows
        .map((stage) => stage.assigned_to_user_id)
        .filter((userId): userId is string => userId !== null);
      if (new Set(assignedApprovers).size !== assignedApprovers.length) {
        throw new Error("idfinder_grant_stage_approvers_must_be_distinct");
      }
      if (assignedApprovers.length > 0) {
        const eligible = await tx.query<{ id: string }>(
          `SELECT u.id
           FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id
           JOIN organisations o ON o.id=m.organisation_id
           JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
           WHERE m.organisation_id=$1::uuid AND u.id=ANY($2::uuid[])
             AND u.is_active=true AND m.membership_status='active' AND o.status='active'
           FOR SHARE OF u,m,o,r`,
          [scope.organisationId, assignedApprovers],
        );
        if (eligible.rows.length !== assignedApprovers.length) {
          throw new Error("idfinder_grant_assigned_approver_ineligible");
        }
      }

      await tx.query(
        `INSERT INTO approvals
          (id,organisation_id,requested_by_user_id,approval_type,resource_type,resource_id,summary,status)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder_staff_grant','idfinder_grant_proposal',$4,$5,'pending')`,
        [approvalId, scope.organisationId, actorId, proposalId, input.summary.trim()],
      );
      await tx.query(
        `INSERT INTO idfinder_grant_proposals
          (id,organisation_id,requested_by_user_id,approval_id,grant_payload,proposal_sha256,status,expires_at)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb,$6,'pending',$7::timestamptz)`,
        [proposalId, scope.organisationId, actorId, approvalId, JSON.stringify(input.grant), digest, expiry.toISOString()],
      );
      for (const stage of policy.rows) {
        await tx.query(
          `INSERT INTO approval_stages
            (id,organisation_id,approval_id,stage_number,approver_roles,assigned_to_user_id)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::text[],$6::uuid)`,
          [this.uuid(), scope.organisationId, approvalId, stage.stage_number, stage.approver_roles, stage.assigned_to_user_id],
        );
      }
      await tx.query(
        `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'submitted',$4::uuid,'ID Finder grant proposal submitted',$5::jsonb)`,
        [this.uuid(), scope.organisationId, approvalId, actorId,
          JSON.stringify({ proposalId, proposalSha256: digest, stageCount: 2 })],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder.grant_proposal_submitted',
           'idfinder_grant_proposal',$4,'success',$5,$6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, proposalId, this.uuid(),
          JSON.stringify({ approvalId, proposalSha256: digest })],
      );
      return { proposalId, approvalId, digest, status: "pending" };
    });
  }

  async createRevocation(
    scope: IdFinderGrantProposalScope,
    input: {
      grant: {
        id: string; staffSubject: string; organisationId: string; permission: string;
        customerSubject: string | null; grantedBySubject: string;
        firstApproverSubject: string; secondApproverSubject: string;
        reason: string; approvalReference: string; effectiveAt: string; expiresAt: string;
      };
      grantSha256: string;
      reason: string;
      approvalReference: string;
      summary: string;
    },
  ) {
    if (!scope.roles.includes("super_admin")) throw new Error("idfinder_grant_revoke_super_admin_required");
    if (!input || !input.grant || !/^[0-9a-f]{64}$/.test(input.grantSha256) ||
        typeof input.reason !== "string" || input.reason.trim().length < 3 || input.reason.trim().length > 500 ||
        typeof input.approvalReference !== "string" || input.approvalReference.trim().length < 1 || input.approvalReference.trim().length > 160 ||
        typeof input.summary !== "string" || input.summary.trim().length < 3 || input.summary.trim().length > 500 ||
        input.grant.organisationId !== scope.organisationId || !/^[0-9a-f-]{36}$/i.test(input.grant.id)) {
      throw new Error("idfinder_grant_revoke_proposal_invalid");
    }
    const verifiedDigest = createIdFinderPersistedGrantSha256(input.grant);
    if (!verifiedDigest || verifiedDigest !== input.grantSha256) throw new Error("idfinder_grant_revoke_snapshot_digest_mismatch");
    if (scope.actorSubject === input.grant.staffSubject) {
      throw new Error("idfinder_grant_revoke_requester_is_grant_recipient");
    }
    const proposalId = this.uuid();
    const approvalId = this.uuid();
    const expiry = new Date(this.now().getTime() + 24 * 60 * 60 * 1000);
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<ActorRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o,r`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("idfinder_grant_revoke_active_super_admin_required");
      const policy = await tx.query<StagePolicyRow>(
        `SELECT s.stage_number,s.approver_roles,s.assigned_to_user_id
         FROM approval_policy_stages s
         JOIN approval_policies p ON p.organisation_id=s.organisation_id
           AND p.approval_type=s.approval_type AND p.active=true
         WHERE s.organisation_id=$1::uuid AND s.approval_type='idfinder_staff_grant_revoke'
         ORDER BY s.stage_number FOR SHARE OF s,p`,
        [scope.organisationId],
      );
      if (policy.rows.length !== 2 || policy.rows.some((stage, index) =>
        stage.stage_number !== index + 1 || stage.approver_roles.length !== 1 ||
        stage.approver_roles[0] !== "super_admin")) {
        throw new Error("idfinder_grant_revoke_requires_two_super_admin_stages");
      }
      if (policy.rows.some((stage) => stage.assigned_to_user_id === actorId)) {
        throw new Error("idfinder_grant_revoke_requester_cannot_be_assigned_approver");
      }
      const assigned = policy.rows.map((stage) => stage.assigned_to_user_id)
        .filter((value): value is string => value !== null);
      if (new Set(assigned).size !== assigned.length) throw new Error("idfinder_grant_revoke_stage_approvers_must_be_distinct");
      if (assigned.length) {
        const eligible = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id
           JOIN organisations o ON o.id=m.organisation_id
           JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
           WHERE m.organisation_id=$1::uuid AND u.id=ANY($2::uuid[])
             AND u.is_active=true AND m.membership_status='active' AND o.status='active'
           FOR SHARE OF u,m,o,r`,
          [scope.organisationId, assigned],
        );
        if (eligible.rows.length !== assigned.length) throw new Error("idfinder_grant_revoke_assigned_approver_ineligible");
      }
      await tx.query(
        `INSERT INTO approvals
          (id,organisation_id,requested_by_user_id,approval_type,resource_type,resource_id,summary,status)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder_staff_grant_revoke','idfinder_grant_revocation_proposal',$4,$5,'pending')`,
        [approvalId, scope.organisationId, actorId, proposalId, input.summary.trim()],
      );
      await tx.query(
        `INSERT INTO idfinder_grant_revocation_proposals
          (id,organisation_id,requested_by_user_id,approval_id,grant_id,grant_snapshot,
           grant_sha256,reason,approval_reference,summary,status,expires_at)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::jsonb,$7,$8,$9,$10,'pending',$11::timestamptz)`,
        [proposalId, scope.organisationId, actorId, approvalId, input.grant.id,
          JSON.stringify(input.grant), input.grantSha256, input.reason.trim(),
          input.approvalReference.trim(), input.summary.trim(), expiry.toISOString()],
      );
      for (const stage of policy.rows) {
        await tx.query(
          `INSERT INTO approval_stages
            (id,organisation_id,approval_id,stage_number,approver_roles,assigned_to_user_id)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::text[],$6::uuid)`,
          [this.uuid(), scope.organisationId, approvalId, stage.stage_number, stage.approver_roles, stage.assigned_to_user_id],
        );
      }
      await tx.query(
        `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'submitted',$4::uuid,'ID Finder grant revocation submitted',$5::jsonb)`,
        [this.uuid(), scope.organisationId, approvalId, actorId,
          JSON.stringify({ proposalId, grantId: input.grant.id, grantSha256: input.grantSha256, stageCount: 2 })],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder.grant_revocation_proposal_submitted',
           'idfinder_grant_revocation_proposal',$4,'success',$5,$6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, proposalId, this.uuid(),
          JSON.stringify({ approvalId, grantId: input.grant.id, grantSha256: input.grantSha256 })],
      );
      return { proposalId, approvalId, grantId: input.grant.id, grantSha256: input.grantSha256, status: "pending" };
    });
  }

  async verifyStoredProposal(tx: ApprovalTransaction, scope: IdFinderGrantProposalScope, approvalId: string) {
    const result = await tx.query<{
      id: string; grant_payload: IdFinderGrantProposal; proposal_sha256: string;
      status: string; expires_at: Date | string; requested_by_user_id: string;
    }>(
      `SELECT p.id,p.grant_payload,p.proposal_sha256,p.status,p.expires_at,p.requested_by_user_id
       FROM idfinder_grant_proposals p
       WHERE p.organisation_id=$1::uuid AND p.approval_id=$2::uuid
       FOR UPDATE`,
      [scope.organisationId, approvalId],
    );
    const proposal = result.rows[0];
    if (!proposal || proposal.status !== "pending" || new Date(proposal.expires_at) <= this.now()) {
      throw new Error("idfinder_grant_proposal_not_actionable");
    }
    const expected = createIdFinderGrantProposalSha256({
      proposalId: proposal.id, organisationId: scope.organisationId, grant: proposal.grant_payload,
    });
    if (expected !== proposal.proposal_sha256) throw new Error("idfinder_grant_proposal_digest_mismatch");
    return { ...proposal, digest: expected };
  }

  async decide(
    scope: IdFinderGrantProposalScope,
    approvalId: string,
    input: { decision: "approved" | "rejected"; note: string },
  ) {
    if (!scope.roles.includes("super_admin")) throw new Error("idfinder_grant_super_admin_required");
    if (typeof input.note !== "string" || input.note.trim().length < 3 || input.note.trim().length > 2000) {
      throw new Error("idfinder_grant_decision_note_invalid");
    }
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<ActorRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o,r`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("idfinder_grant_active_super_admin_required");

      const approvalResult = await tx.query<{
        id: string; status: string; requested_by_user_id: string; resource_id: string;
      }>(
        `SELECT id,status,requested_by_user_id,resource_id FROM approvals
         WHERE id=$1::uuid AND organisation_id=$2::uuid
           AND approval_type='idfinder_staff_grant' AND resource_type='idfinder_grant_proposal'
         FOR UPDATE`,
        [approvalId, scope.organisationId],
      );
      const approval = approvalResult.rows[0];
      if (!approval || approval.status !== "pending") throw new Error("idfinder_grant_approval_not_actionable");
      if (approval.requested_by_user_id === actorId) throw new Error("idfinder_grant_requester_cannot_approve");

      const proposal = await this.verifyStoredProposal(tx, scope, approvalId);
      if (proposal.id !== approval.resource_id) throw new Error("idfinder_grant_proposal_link_mismatch");

      const stages = await tx.query<{
        id: string; stage_number: number; approver_roles: string[];
        assigned_to_user_id: string | null; decided_by_user_id: string | null;
        decision: string | null;
      }>(
        `SELECT id,stage_number,approver_roles,assigned_to_user_id,decided_by_user_id,decision
         FROM approval_stages WHERE organisation_id=$1::uuid AND approval_id=$2::uuid
         ORDER BY stage_number FOR UPDATE`,
        [scope.organisationId, approvalId],
      );
      if (stages.rows.length !== 2 || stages.rows.some((stage, index) =>
        stage.stage_number !== index + 1 || stage.approver_roles.length !== 1 ||
        stage.approver_roles[0] !== "super_admin")) {
        throw new Error("idfinder_grant_requires_two_super_admin_stages");
      }
      const priorDecisions = stages.rows.filter((stage) => stage.decided_by_user_id !== null);
      const firstPendingIndex = stages.rows.findIndex((stage) => stage.decision === null);
      if (priorDecisions.some((stage) => stage.decision !== "approved") ||
          (firstPendingIndex >= 0 && stages.rows.slice(firstPendingIndex + 1).some((stage) => stage.decision !== null))) {
        throw new Error("idfinder_grant_stage_sequence_invalid");
      }
      if (priorDecisions.some((stage) => stage.decided_by_user_id === actorId)) {
        throw new Error("idfinder_grant_requires_two_distinct_super_admins");
      }
      const current = stages.rows.find((stage) => stage.decision === null);
      if (stages.rows.some((stage) => stage.id !== current?.id && stage.assigned_to_user_id === actorId)) {
        throw new Error("idfinder_grant_approver_reserved_for_other_stage");
      }
      if (!current || (current.assigned_to_user_id && current.assigned_to_user_id !== actorId)) {
        throw new Error("idfinder_grant_stage_not_actionable");
      }

      const changed = await tx.query<{ id: string }>(
        `UPDATE approval_stages SET decision=$1,note=$2,decided_by_user_id=$3::uuid,decided_at=now()
         WHERE id=$4::uuid AND organisation_id=$5::uuid AND decision IS NULL
         RETURNING id`,
        [input.decision, input.note.trim(), actorId, current.id, scope.organisationId],
      );
      if (!changed.rows[0]) throw new Error("idfinder_grant_stage_race");
      const finalDecision = input.decision === "rejected" || current.stage_number === 2;
      const approvalStatus = input.decision === "rejected" ? "rejected" : finalDecision ? "approved" : "pending";

      if (finalDecision) {
        await tx.query(
          `UPDATE approvals SET status=$1,decision_note=$2,decided_by_user_id=$3::uuid,decided_at=now(),updated_at=now()
           WHERE id=$4::uuid AND organisation_id=$5::uuid AND status='pending'`,
          [approvalStatus, input.note.trim(), actorId, approvalId, scope.organisationId],
        );
        await tx.query(
          `UPDATE idfinder_grant_proposals SET status=$1
           WHERE id=$2::uuid AND organisation_id=$3::uuid AND status='pending'`,
          [approvalStatus, proposal.id, scope.organisationId],
        );
      }
      await tx.query(
        `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::uuid,$6,$7::jsonb)`,
        [this.uuid(), scope.organisationId, approvalId, input.decision, actorId, input.note.trim(),
          JSON.stringify({ stageNumber: current.stage_number, proposalId: proposal.id, proposalSha256: proposal.digest })],
      );
      await tx.query(
        `INSERT INTO audit_events
         (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder.grant_proposal_decided',
           'idfinder_grant_proposal',$4,'success',$5,$6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, proposal.id, this.uuid(),
          JSON.stringify({ decision: input.decision, approvalId, stageNumber: current.stage_number, proposalSha256: proposal.digest })],
      );
      return {
        proposalId: proposal.id, approvalId, digest: proposal.digest,
        status: approvalStatus, stageNumber: current.stage_number, finalDecision,
      };
    });
  }

  async decideRevocation(
    scope: IdFinderGrantProposalScope,
    approvalId: string,
    input: { decision: "approved" | "rejected"; note: string },
  ) {
    if (!scope.roles.includes("super_admin")) throw new Error("idfinder_grant_revoke_super_admin_required");
    if (!/^[0-9a-f-]{36}$/i.test(approvalId) ||
        !input || !["approved", "rejected"].includes(input.decision) ||
        typeof input.note !== "string" || input.note.trim().length < 3 || input.note.trim().length > 2000) {
      throw new Error("idfinder_grant_revoke_decision_invalid");
    }
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<ActorRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o,r`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("idfinder_grant_revoke_active_super_admin_required");
      const approvalResult = await tx.query<{
        id: string; status: string; requested_by_user_id: string; resource_id: string;
      }>(
        `SELECT id,status,requested_by_user_id,resource_id FROM approvals
         WHERE id=$1::uuid AND organisation_id=$2::uuid
           AND approval_type='idfinder_staff_grant_revoke'
           AND resource_type='idfinder_grant_revocation_proposal'
         FOR UPDATE`,
        [approvalId, scope.organisationId],
      );
      const approval = approvalResult.rows[0];
      if (!approval || approval.status !== "pending") throw new Error("idfinder_grant_revoke_approval_not_actionable");
      if (approval.requested_by_user_id === actorId) throw new Error("idfinder_grant_revoke_requester_cannot_approve");
      const proposalResult = await tx.query<{
        id: string; grant_snapshot: Record<string, unknown>; grant_sha256: string;
        status: string; expires_at: Date | string; requested_by_user_id: string;
      }>(
        `SELECT id,grant_snapshot,grant_sha256,status,expires_at,requested_by_user_id
         FROM idfinder_grant_revocation_proposals
         WHERE organisation_id=$1::uuid AND approval_id=$2::uuid
         FOR UPDATE`,
        [scope.organisationId, approvalId],
      );
      const proposal = proposalResult.rows[0];
      if (!proposal || proposal.id !== approval.resource_id ||
          proposal.requested_by_user_id !== approval.requested_by_user_id ||
          proposal.status !== "pending" || new Date(proposal.expires_at) <= this.now()) {
        throw new Error("idfinder_grant_revoke_proposal_not_actionable");
      }
      const digest = createIdFinderPersistedGrantSha256(proposal.grant_snapshot as any);
      if (!digest || digest !== proposal.grant_sha256) throw new Error("idfinder_grant_revoke_digest_mismatch");
      const stages = await tx.query<{
        id: string; stage_number: number; approver_roles: string[];
        assigned_to_user_id: string | null; decided_by_user_id: string | null;
        decision: string | null;
      }>(
        `SELECT id,stage_number,approver_roles,assigned_to_user_id,decided_by_user_id,decision
         FROM approval_stages WHERE organisation_id=$1::uuid AND approval_id=$2::uuid
         ORDER BY stage_number FOR UPDATE`,
        [scope.organisationId, approvalId],
      );
      if (stages.rows.length !== 2 || stages.rows.some((stage, index) =>
        stage.stage_number !== index + 1 || stage.approver_roles.length !== 1 ||
        stage.approver_roles[0] !== "super_admin")) {
        throw new Error("idfinder_grant_revoke_requires_two_super_admin_stages");
      }
      const prior = stages.rows.filter((stage) => stage.decided_by_user_id !== null);
      const current = stages.rows.find((stage) => stage.decision === null);
      if (prior.some((stage) => stage.decision !== "approved") ||
          (current && stages.rows.slice(current.stage_number).some((stage) => stage.decision !== null))) {
        throw new Error("idfinder_grant_revoke_stage_sequence_invalid");
      }
      if (prior.some((stage) => stage.decided_by_user_id === actorId)) {
        throw new Error("idfinder_grant_revoke_requires_two_distinct_super_admins");
      }
      if (stages.rows.some((stage) => stage.id !== current?.id && stage.assigned_to_user_id === actorId)) {
        throw new Error("idfinder_grant_revoke_approver_reserved_for_other_stage");
      }
      if (!current || (current.assigned_to_user_id && current.assigned_to_user_id !== actorId)) {
        throw new Error("idfinder_grant_revoke_stage_not_actionable");
      }
      const grant = proposal.grant_snapshot as {
        staffSubject?: string; grantedBySubject?: string;
      };
      const actorSubject = scope.actorSubject;
      if (actorSubject === grant.staffSubject || actorSubject === grant.grantedBySubject) {
        throw new Error("idfinder_grant_revoke_conflicted_approver");
      }
      const changed = await tx.query<{ id: string }>(
        `UPDATE approval_stages SET decision=$1,note=$2,decided_by_user_id=$3::uuid,decided_at=now()
         WHERE id=$4::uuid AND organisation_id=$5::uuid AND decision IS NULL RETURNING id`,
        [input.decision, input.note.trim(), actorId, current.id, scope.organisationId],
      );
      if (!changed.rows[0]) throw new Error("idfinder_grant_revoke_stage_race");
      const finalDecision = input.decision === "rejected" || current.stage_number === 2;
      const status = input.decision === "rejected" ? "rejected" : finalDecision ? "approved" : "pending";
      if (finalDecision) {
        await tx.query(
          `UPDATE approvals SET status=$1,decision_note=$2,decided_by_user_id=$3::uuid,decided_at=now(),updated_at=now()
           WHERE id=$4::uuid AND organisation_id=$5::uuid AND status='pending'`,
          [status, input.note.trim(), actorId, approvalId, scope.organisationId],
        );
        await tx.query(
          `UPDATE idfinder_grant_revocation_proposals SET status=$1
           WHERE id=$2::uuid AND organisation_id=$3::uuid AND status='pending'`,
          [status, proposal.id, scope.organisationId],
        );
      }
      await tx.query(
        `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::uuid,$6,$7::jsonb)`,
        [this.uuid(), scope.organisationId, approvalId, input.decision, actorId, input.note.trim(),
          JSON.stringify({ stageNumber: current.stage_number, proposalId: proposal.id, grantSha256: digest })],
      );
      await tx.query(
        `INSERT INTO audit_events
         (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder.grant_revocation_proposal_decided',
           'idfinder_grant_revocation_proposal',$4,'success',$5,$6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, proposal.id, this.uuid(),
          JSON.stringify({ decision: input.decision, approvalId, stageNumber: current.stage_number, grantSha256: digest })],
      );
      return { proposalId: proposal.id, approvalId, grantSha256: digest, status, stageNumber: current.stage_number, finalDecision };
    });
  }

  async getApprovedRevocationEvidence(scope: IdFinderGrantProposalScope, approvalId: string) {
    if (!scope.roles.includes("super_admin")) throw new Error("idfinder_grant_revoke_super_admin_required");
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<ActorRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o,r`,
        [scope.organisationId, scope.actorSubject],
      );
      if (!actor.rows[0]) throw new Error("idfinder_grant_revoke_active_super_admin_required");
      const result = await tx.query<{
        proposal_id: string; grant_snapshot: Record<string, unknown>; grant_sha256: string;
        proposal_reason: string; proposal_approval_reference: string;
        proposal_status: string; approval_status: string; requester_subject: string;
        expires_at: Date | string;
      }>(
        `SELECT p.id AS proposal_id,p.grant_snapshot,p.grant_sha256,
                p.reason AS proposal_reason,p.approval_reference AS proposal_approval_reference,
                p.status AS proposal_status,a.status AS approval_status,
                requester.identity_subject AS requester_subject,p.expires_at
         FROM idfinder_grant_revocation_proposals p
         JOIN approvals a ON a.id=p.approval_id AND a.organisation_id=p.organisation_id
           AND a.requested_by_user_id=p.requested_by_user_id
           AND a.resource_id=p.id::text
         JOIN platform_users requester ON requester.id=p.requested_by_user_id
         JOIN organisation_memberships m ON m.user_id=requester.id AND m.organisation_id=p.organisation_id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=requester.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE p.organisation_id=$1::uuid AND p.approval_id=$2::uuid
           AND a.approval_type='idfinder_staff_grant_revoke'
           AND a.resource_type='idfinder_grant_revocation_proposal'
           AND requester.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF p,a,requester,m,o,r`,
        [scope.organisationId, approvalId],
      );
      const proposal = result.rows[0];
      if (!proposal || proposal.proposal_status !== "approved" || proposal.approval_status !== "approved" ||
          new Date(proposal.expires_at) <= this.now()) {
        throw new Error("idfinder_grant_revoke_final_approval_not_confirmed");
      }
      const grant = proposal.grant_snapshot as {
        id: string; staffSubject: string; organisationId: string; grantedBySubject: string;
        permission: string; customerSubject: string | null; firstApproverSubject: string;
        secondApproverSubject: string; reason: string; approvalReference: string;
        effectiveAt: string; expiresAt: string;
      };
      const digest = createIdFinderPersistedGrantSha256(grant);
      if (!digest || digest !== proposal.grant_sha256 || grant.organisationId !== scope.organisationId) {
        throw new Error("idfinder_grant_revoke_digest_mismatch");
      }
      const stages = await tx.query<{
        stage_number: number; decision: string | null; decided_by_subject: string | null;
      }>(
        `SELECT s.stage_number,s.decision,u.identity_subject AS decided_by_subject
         FROM approval_stages s
         JOIN platform_users u ON u.id=s.decided_by_user_id
         JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=s.organisation_id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE s.organisation_id=$1::uuid AND s.approval_id=$2::uuid
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         ORDER BY s.stage_number FOR SHARE OF s,u,m,o,r`,
        [scope.organisationId, approvalId],
      );
      if (stages.rows.length !== 2 || stages.rows[0]?.stage_number !== 1 ||
          stages.rows[0]?.decision !== "approved" || stages.rows[1]?.stage_number !== 2 ||
          stages.rows[1]?.decision !== "approved" || !stages.rows[0]?.decided_by_subject ||
          !stages.rows[1]?.decided_by_subject ||
          stages.rows[0].decided_by_subject === stages.rows[1].decided_by_subject) {
        throw new Error("idfinder_grant_revoke_two_distinct_approvals_not_confirmed");
      }
      if ([proposal.requester_subject, stages.rows[0].decided_by_subject, stages.rows[1].decided_by_subject]
        .includes(grant.staffSubject)) {
        throw new Error("idfinder_grant_revoke_identity_conflict");
      }
      return {
        grantId: grant.id,
        organisationId: scope.organisationId,
        grantSha256: digest,
        staffSubject: grant.staffSubject,
        requesterSubject: proposal.requester_subject,
        firstApproverSubject: stages.rows[0].decided_by_subject,
        secondApproverSubject: stages.rows[1].decided_by_subject,
        reason: proposal.proposal_reason,
        approvalReference: proposal.proposal_approval_reference,
        approvalStatus: "approved" as const,
        stageDecisions: [
          { decision: "approved" as const, decidedBySubject: stages.rows[0].decided_by_subject },
          { decision: "approved" as const, decidedBySubject: stages.rows[1].decided_by_subject },
        ] as const,
      };
    });
  }

  async markRevocationConsumed(scope: IdFinderGrantProposalScope, approvalId: string) {
    return this.db.transaction(async (tx) => {
      const actor = await tx.query<ActorRow>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o,r`,
        [scope.organisationId, scope.actorSubject],
      );
      const actorId = actor.rows[0]?.id;
      if (!actorId) throw new Error("idfinder_grant_revoke_active_super_admin_required");
      const result = await tx.query<{ id: string; status: string }>(
        `SELECT id,status FROM idfinder_grant_revocation_proposals
         WHERE organisation_id=$1::uuid AND approval_id=$2::uuid FOR UPDATE`,
        [scope.organisationId, approvalId],
      );
      const proposal = result.rows[0];
      if (!proposal) throw new Error("idfinder_grant_revoke_proposal_not_found");
      if (proposal.status === "consumed") return { status: "consumed", proposalId: proposal.id };
      if (proposal.status !== "approved") throw new Error("idfinder_grant_revoke_proposal_not_approved");
      await tx.query(
        `UPDATE idfinder_grant_revocation_proposals SET status='consumed'
         WHERE id=$1::uuid AND organisation_id=$2::uuid AND status='approved'`,
        [proposal.id, scope.organisationId],
      );
      await tx.query(
        `INSERT INTO audit_events
         (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'idfinder.grant_revocation_dispatched',
           'idfinder_grant_revocation_proposal',$4,'success',$5,$6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, proposal.id, this.uuid(),
          JSON.stringify({ approvalId, status: "consumed" })],
      );
      return { status: "consumed", proposalId: proposal.id };
    });
  }

  /**
   * Re-reads and locks the final approved proposal and both approval-stage
   * records before returning the minimum evidence required by the signer.
   * This method never accepts approval evidence from the caller.
   */
  async getApprovedCapabilityEvidence(scope: IdFinderGrantProposalScope, approvalId: string) {
    return this.db.transaction(async (tx) => {
      const result = await tx.query<{
        proposal_id: string;
        grant_payload: IdFinderGrantProposal;
        proposal_sha256: string;
        proposal_status: string;
        approval_status: string;
        requester_subject: string;
        expires_at: Date | string;
      }>(
        `SELECT p.id AS proposal_id,p.grant_payload,p.proposal_sha256,
                p.status AS proposal_status,a.status AS approval_status,
                requester.identity_subject AS requester_subject,p.expires_at
         FROM idfinder_grant_proposals p
         JOIN approvals a ON a.id=p.approval_id AND a.organisation_id=p.organisation_id
           AND a.requested_by_user_id=p.requested_by_user_id
           AND a.resource_id=p.id::text
         JOIN platform_users requester ON requester.id=p.requested_by_user_id
         JOIN organisation_memberships requester_membership
           ON requester_membership.user_id=requester.id AND requester_membership.organisation_id=p.organisation_id
         JOIN organisations requester_organisation ON requester_organisation.id=requester_membership.organisation_id
         JOIN user_roles requester_role
           ON requester_role.user_id=requester.id AND requester_role.role='super_admin'
           AND requester_role.division_id IS NULL
         WHERE p.organisation_id=$1::uuid AND p.approval_id=$2::uuid
           AND a.approval_type='idfinder_staff_grant'
           AND a.resource_type='idfinder_grant_proposal'
           AND requester.is_active=true AND requester_membership.membership_status='active'
           AND requester_organisation.status='active'
         FOR SHARE OF p,a,requester,requester_membership,requester_organisation,requester_role`,
        [scope.organisationId, approvalId],
      );
      const proposal = result.rows[0];
      if (!proposal || proposal.proposal_status !== "approved" || proposal.approval_status !== "approved" ||
          new Date(proposal.expires_at) <= this.now()) {
        throw new Error("idfinder_grant_final_approval_not_confirmed");
      }
      const expected = createIdFinderGrantProposalSha256({
        proposalId: proposal.proposal_id,
        organisationId: scope.organisationId,
        grant: proposal.grant_payload,
      });
      if (expected !== proposal.proposal_sha256) throw new Error("idfinder_grant_proposal_digest_mismatch");

      const stages = await tx.query<{
        stage_number: number;
        decision: string | null;
        decided_by_subject: string | null;
      }>(
        `SELECT s.stage_number,s.decision,u.identity_subject AS decided_by_subject
         FROM approval_stages s
         JOIN platform_users u ON u.id=s.decided_by_user_id
         JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=s.organisation_id
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
         WHERE s.organisation_id=$1::uuid AND s.approval_id=$2::uuid
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         ORDER BY s.stage_number FOR SHARE OF s,u,m,o,r`,
        [scope.organisationId, approvalId],
      );
      if (stages.rows.length !== 2 ||
          stages.rows[0]?.stage_number !== 1 || stages.rows[0]?.decision !== "approved" ||
          stages.rows[1]?.stage_number !== 2 || stages.rows[1]?.decision !== "approved" ||
          !stages.rows[0]?.decided_by_subject || !stages.rows[1]?.decided_by_subject ||
          stages.rows[0].decided_by_subject === stages.rows[1].decided_by_subject) {
        throw new Error("idfinder_grant_two_distinct_approvals_not_confirmed");
      }
      return {
        proposalId: proposal.proposal_id,
        organisationId: scope.organisationId,
        proposalSha256: expected,
        requesterSubject: proposal.requester_subject,
        firstApproverSubject: stages.rows[0].decided_by_subject,
        secondApproverSubject: stages.rows[1].decided_by_subject,
        staffSubject: proposal.grant_payload.staffSubject,
        permission: proposal.grant_payload.permission,
        customerSubject: proposal.grant_payload.customerSubject ?? null,
        reason: proposal.grant_payload.reason,
        approvalReference: proposal.grant_payload.approvalReference,
        effectiveAt: proposal.grant_payload.effectiveAt,
        expiresAt: proposal.grant_payload.expiresAt,
        approvalStatus: "approved" as const,
        stageDecisions: [
          { decision: "approved" as const, decidedBySubject: stages.rows[0].decided_by_subject },
          { decision: "approved" as const, decidedBySubject: stages.rows[1].decided_by_subject },
        ] as const,
      };
    });
  }

}
