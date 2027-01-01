import { randomUUID } from "node:crypto";
import type { SqlResult } from "../dashboard/postgres-overview-provider.js";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import { createIdFinderGrantProposalSha256, type IdFinderGrantProposal } from "./grant-proposal-digest.js";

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
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin'
         WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
           AND u.is_active=true AND m.membership_status='active' AND o.status='active'
         FOR SHARE OF u,m,o`,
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
      if (policy.rows.length !== 2 ||
          policy.rows.some((stage, index) => stage.stage_number !== index + 1 ||
            stage.approver_roles.length !== 1 || stage.approver_roles[0] !== "super_admin")) {
        throw new Error("idfinder_grant_requires_two_super_admin_stages");
      }
      if (policy.rows.some((stage) => stage.assigned_to_user_id === actorId)) {
        throw new Error("idfinder_grant_requester_cannot_be_assigned_approver");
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
}
