import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { AuthenticatedPrincipal } from "./principal.js";
import { requireAnyRole } from "./authorization.js";
import { createIdFinderGrantPayloadSha256, type IdFinderGrantPayload } from "./idfinder-grant-payload-digest.js";
import { createIdFinderGrantAdminAssertion } from "./idfinder-grant-admin-assertion.js";
import { createIdFinderRecipientEligibilityAssertion } from "./idfinder-recipient-assertion.js";
import { getIdFinderStaffPlatformFetch } from "../runtime-bindings.js";

interface Queryable {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface TransactionalDatabase extends Queryable {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
}
const UUID = z.string().uuid();
const GrantInput = z.object({
  staffSubject: z.string().trim().min(1).max(255),
  permission: z.enum(["idfinder.policy.read", "idfinder.workflow_metadata.read", "idfinder.consent_support.read"]),
  customerSubject: z.string().trim().min(1).max(255).nullable().optional(),
  reason: z.string().trim().min(10).max(500),
  approvalReference: z.string().trim().min(3).max(160),
  effectiveAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
}).strict().superRefine((grant, ctx) => {
  if (grant.permission === "idfinder.policy.read" && grant.customerSubject != null) {
    ctx.addIssue({ code: "custom", message: "policy_read_must_be_unscoped", path: ["customerSubject"] });
  }
  if (grant.permission !== "idfinder.policy.read" && !grant.customerSubject) {
    ctx.addIssue({ code: "custom", message: "customer_scope_required", path: ["customerSubject"] });
  }
  const start = Date.parse(grant.effectiveAt);
  const end = Date.parse(grant.expiresAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < Date.now() - 30_000 ||
      end <= start || end - start > 30 * 24 * 60 * 60 * 1000) {
    ctx.addIssue({ code: "custom", message: "invalid_grant_period", path: ["expiresAt"] });
  }
});

interface ActiveAdminRow { subject: string; organisation_id: string; }
interface EligibleRecipientRow { subject: string; organisation_id: string; }
interface ProposalRow {
  id: string; organisation_id: string; requester_subject: string; recipient_subject: string;
  grant_payload: IdFinderGrantPayload; grant_payload_sha256: string; status: string;
  approver_subject: string | null;
}
interface AdminAssertionRow { subject: string; organisation_id: string; roles: string[]; }

async function resolveActiveSuperAdmin(db: Queryable, principal: AuthenticatedPrincipal): Promise<ActiveAdminRow | null> {
  if (!principal.organisationId || !UUID.safeParse(principal.organisationId).success) return null;
  const result = await db.query<ActiveAdminRow>(
    `SELECT pu.identity_subject AS subject, om.organisation_id::text AS organisation_id
       FROM platform_users pu
       JOIN organisation_memberships om ON om.user_id=pu.id
        AND om.organisation_id=$2::uuid AND om.membership_status='active'
       JOIN organisations o ON o.id=om.organisation_id AND o.status='active'
       JOIN user_roles ur ON ur.user_id=pu.id AND ur.role='super_admin'
      WHERE pu.identity_subject=$1 AND pu.is_active=true
      GROUP BY pu.identity_subject, om.organisation_id
      HAVING count(DISTINCT om.organisation_id)=1
      LIMIT 2`,
    [principal.subject, principal.organisationId],
  );
  return result.rows.length === 1 ? result.rows[0]! : null;
}

export function createIdFinderGrantProposalRouter(db?: TransactionalDatabase) {
  const router = Router();

  router.post("/admin/idfinder/grant-proposals", requireAnyRole("super_admin"), async (req, res) => {
    if (!db) return res.status(503).json({ error: "idfinder_proposal_storage_unavailable" });
    const principal = req.principal!;
    const activeAdmin = await resolveActiveSuperAdmin(db, principal).catch(() => null);
    if (!activeAdmin || activeAdmin.subject !== principal.subject) {
      return res.status(403).json({ error: "active_super_admin_membership_required" });
    }
    const parsed = z.object({ grant: GrantInput }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_idfinder_grant_proposal" });
    const grant: IdFinderGrantPayload = {
      ...parsed.data.grant,
      customerSubject: parsed.data.grant.customerSubject ?? null,
    };
    if (grant.staffSubject === activeAdmin.subject) {
      return res.status(400).json({ error: "grant_recipient_must_be_another_staff_member" });
    }
    try {
      const id = randomUUID();
      const digest = createIdFinderGrantPayloadSha256({
        proposalId: id, organisationId: activeAdmin.organisation_id, grant,
      });
      const created = await db.transaction(async (tx) => {
        const recipient = await tx.query<EligibleRecipientRow>(
          `SELECT pu.identity_subject AS subject, om.organisation_id::text AS organisation_id
             FROM platform_users pu
             JOIN organisation_memberships om ON om.user_id=pu.id
              AND om.organisation_id=$2::uuid AND om.membership_status='active'
             JOIN organisations o ON o.id=om.organisation_id AND o.status='active'
             JOIN staff_profiles sp ON sp.user_id=pu.id
              AND sp.organisation_id=om.organisation_id AND sp.employment_status='active'
            WHERE pu.identity_subject=$1 AND pu.is_active=true
            LIMIT 2 FOR SHARE OF pu,om,o,sp`,
          [grant.staffSubject, activeAdmin.organisation_id],
        );
        if (recipient.rows.length !== 1 ||
            recipient.rows[0]?.subject !== grant.staffSubject ||
            recipient.rows[0]?.organisation_id !== activeAdmin.organisation_id) return false;
        const inserted = await tx.query(
          `INSERT INTO idfinder_staff_grant_proposals
           (id,organisation_id,requester_subject,recipient_subject,grant_payload,grant_payload_sha256)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5::jsonb,$6)
           RETURNING id`,
          [id, activeAdmin.organisation_id, activeAdmin.subject, grant.staffSubject, JSON.stringify(grant), digest],
        );
        if (!inserted.rows.length) throw new Error("proposal_insert_failed");
        await tx.query(
          `INSERT INTO idfinder_staff_grant_proposal_events
           (proposal_id,event_type,actor_subject,event_payload)
           VALUES ($1::uuid,'proposed',$2,$3::jsonb)`,
          [id, activeAdmin.subject, JSON.stringify({ grantPayloadSha256: digest })],
        );
        return true;
      });
      if (!created) return res.status(409).json({ error: "recipient_not_active_staff_in_organisation" });
      res.setHeader("Cache-Control", "no-store");
      return res.status(201).json({ proposal: { id, status: "pending", recipientSubject: grant.staffSubject, grantPayloadSha256: digest } });
    } catch {
      return res.status(503).json({ error: "idfinder_proposal_creation_unavailable" });
    }
  });

  router.post("/admin/idfinder/grant-proposals/:proposalId/approve", requireAnyRole("super_admin"), async (req, res) => {
    if (!db) return res.status(503).json({ error: "idfinder_proposal_storage_unavailable" });
    const principal = req.principal!;
    const approver = await resolveActiveSuperAdmin(db, principal).catch(() => null);
    if (!approver || approver.subject !== principal.subject) {
      return res.status(403).json({ error: "active_super_admin_membership_required" });
    }
    const proposalId = UUID.safeParse(req.params.proposalId);
    const body = z.object({ approvalReason: z.string().trim().min(10).max(500) }).strict().safeParse(req.body);
    if (!proposalId.success || !body.success) {
      return res.status(400).json({ error: "invalid_idfinder_grant_approval" });
    }
    const serviceFetch = getIdFinderStaffPlatformFetch();
    const serviceSecret = process.env.IDFINDER_INTERNAL_SERVICE_SECRET;
    const adminPrivateKey = process.env.IDFINDER_GRANT_ADMIN_ASSERTION_PRIVATE_KEY;
    const recipientPrivateKey = process.env.IDFINDER_RECIPIENT_ASSERTION_PRIVATE_KEY;
    if (!serviceFetch || typeof serviceSecret !== "string" || serviceSecret.length < 32 ||
        typeof adminPrivateKey !== "string" || !adminPrivateKey.includes("BEGIN PRIVATE KEY") ||
        typeof recipientPrivateKey !== "string" || !recipientPrivateKey.includes("BEGIN PRIVATE KEY")) {
      return res.status(503).json({ error: "idfinder_grant_approval_not_configured" });
    }

    // Claim exactly once. A processing proposal is deliberately not retried:
    // the downstream API does not persist proposal IDs as an idempotency key.
    let proposal: ProposalRow | null = null;
    try {
      proposal = await db.transaction(async (tx) => {
        const selected = await tx.query<ProposalRow>(
          `SELECT id,organisation_id::text AS organisation_id,requester_subject,recipient_subject,
                  grant_payload,grant_payload_sha256,status,approver_subject
             FROM idfinder_staff_grant_proposals
            WHERE id=$1::uuid AND organisation_id=$2::uuid
            FOR UPDATE`,
          [proposalId.data, approver.organisation_id],
        );
        const row = selected.rows[0];
        if (!row || row.status !== "pending" || row.requester_subject === approver.subject) return null;
        const updated = await tx.query<ProposalRow>(
          `UPDATE idfinder_staff_grant_proposals
              SET status='processing',approver_subject=$2,approval_reason=$3,last_error_code=NULL
            WHERE id=$1::uuid AND status='pending'
            RETURNING id,organisation_id::text AS organisation_id,requester_subject,recipient_subject,
                      grant_payload,grant_payload_sha256,status,approver_subject`,
          [row.id, approver.subject, body.data.approvalReason],
        );
        if (updated.rows.length !== 1) return null;
        await tx.query(
          `INSERT INTO idfinder_staff_grant_proposal_events
           (proposal_id,event_type,actor_subject,event_payload)
           VALUES ($1::uuid,'approval_started',$2,$3::jsonb)`,
          [row.id, approver.subject, JSON.stringify({ grantPayloadSha256: row.grant_payload_sha256 })],
        );
        return updated.rows[0]!;
      });
    } catch {
      return res.status(503).json({ error: "idfinder_grant_approval_claim_unavailable" });
    }
    if (!proposal) return res.status(409).json({ error: "proposal_not_pending_or_approver_is_requester" });

    try {
      const requesterResult = await db.query<AdminAssertionRow>(
        `SELECT pu.identity_subject AS subject,om.organisation_id::text AS organisation_id,
                COALESCE(array_agg(DISTINCT ur.role) FILTER (WHERE ur.role IS NOT NULL),ARRAY[]::text[]) AS roles
           FROM platform_users pu
           JOIN organisation_memberships om ON om.user_id=pu.id
            AND om.organisation_id=$2::uuid AND om.membership_status='active'
           JOIN organisations o ON o.id=om.organisation_id AND o.status='active'
           JOIN user_roles ur ON ur.user_id=pu.id AND ur.role='super_admin'
          WHERE pu.identity_subject=$1 AND pu.is_active=true
          GROUP BY pu.identity_subject,om.organisation_id
          LIMIT 2`,
        [proposal.requester_subject, proposal.organisation_id],
      );
      const requesterRow = requesterResult.rows.length === 1 ? requesterResult.rows[0] : undefined;
      if (!requesterRow || requesterRow.organisation_id !== proposal.organisation_id) {
        await db.transaction(async (tx) => {
          const failed = await tx.query(
            `UPDATE idfinder_staff_grant_proposals
                SET status='failed',decided_at=now(),last_error_code='requester_no_longer_active'
              WHERE id=$1::uuid AND status='processing'
              RETURNING id`,
            [proposal.id],
          );
          if (failed.rows.length === 1) {
            await tx.query(
              `INSERT INTO idfinder_staff_grant_proposal_events
               (proposal_id,event_type,actor_subject,event_payload)
               VALUES ($1::uuid,'failed',$2,$3::jsonb)`,
              [proposal.id, approver.subject, JSON.stringify({ errorCode: "requester_no_longer_active" })],
            );
          }
        });
        return res.status(409).json({ error: "proposal_requester_no_longer_active_super_admin" });
      }
      const requesterPrincipal: AuthenticatedPrincipal = {
        subject: requesterRow.subject, organisationId: requesterRow.organisation_id,
        roles: requesterRow.roles as AuthenticatedPrincipal["roles"], divisionIds: [], projectIds: [],
      };
      const requesterAssertion = await createIdFinderGrantAdminAssertion({
        principal: requesterPrincipal, grantRole: "requester", proposalId: proposal.id,
        grantPayloadSha256: proposal.grant_payload_sha256, privateKeyPem: adminPrivateKey,
      });
      const approverAssertion = await createIdFinderGrantAdminAssertion({
        principal: { ...principal, organisationId: approver.organisation_id, roles: ["super_admin"] },
        grantRole: "approver", proposalId: proposal.id,
        grantPayloadSha256: proposal.grant_payload_sha256, privateKeyPem: adminPrivateKey,
      });
      const recipientAssertion = await createIdFinderRecipientEligibilityAssertion({
        db, recipientSubject: proposal.recipient_subject, organisationId: proposal.organisation_id,
        requestedBySubject: proposal.requester_subject, proposalId: proposal.id,
        grantPayloadSha256: proposal.grant_payload_sha256, privateKeyPem: recipientPrivateKey,
      });
      if (!requesterAssertion || !approverAssertion || !recipientAssertion) {
        await db.transaction(async (tx) => {
          const failed = await tx.query(
            `UPDATE idfinder_staff_grant_proposals
                SET status='failed',decided_at=now(),last_error_code='assertion_issuance_failed'
              WHERE id=$1::uuid AND status='processing'
              RETURNING id`,
            [proposal.id],
          );
          if (failed.rows.length === 1) {
            await tx.query(
              `INSERT INTO idfinder_staff_grant_proposal_events
               (proposal_id,event_type,actor_subject,event_payload)
               VALUES ($1::uuid,'failed',$2,$3::jsonb)`,
              [proposal.id, approver.subject, JSON.stringify({ errorCode: "assertion_issuance_failed" })],
            );
          }
        });
        return res.status(409).json({ error: "idfinder_grant_assertion_issuance_failed" });
      }

      const downstream = await serviceFetch(new Request("https://api.arftech.com.ng/api/internal/idfinder/staff/grants", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
          "x-arftech-idfinder-service-secret": serviceSecret,
          "x-arftech-idfinder-grant-requester-assertion": requesterAssertion,
          "x-arftech-idfinder-grant-approver-assertion": approverAssertion,
          "x-arftech-idfinder-recipient-eligibility-assertion": recipientAssertion,
        },
        body: JSON.stringify({ action: "create", requestId: proposal.id, grant: proposal.grant_payload }),
      }));
      const result = await downstream.json().catch(() => null) as { created?: boolean; grantId?: string } | null;
      if (!downstream.ok || result?.created !== true || !UUID.safeParse(result.grantId).success) {
        await db.query(
          `UPDATE idfinder_staff_grant_proposals SET last_error_code=$2 WHERE id=$1::uuid AND status='processing'`,
          [proposal.id, `platform_api_http_${downstream.status}`],
        );
        return res.status(502).json({ error: "idfinder_platform_grant_creation_unconfirmed", proposalId: proposal.id });
      }
      await db.transaction(async (tx) => {
        const finalized = await tx.query(
          `UPDATE idfinder_staff_grant_proposals
              SET status='approved',platform_grant_id=$2::uuid,decided_at=now(),last_error_code=NULL
            WHERE id=$1::uuid AND status='processing' AND approver_subject=$3
            RETURNING id`,
          [proposal.id, result.grantId, approver.subject],
        );
        if (finalized.rows.length !== 1) {
          throw new Error("idfinder_proposal_finalize_conflict");
        }
        await tx.query(
          `INSERT INTO idfinder_staff_grant_proposal_events
           (proposal_id,event_type,actor_subject,event_payload)
           VALUES ($1::uuid,'approved',$2,$3::jsonb)`,
          [proposal.id, approver.subject, JSON.stringify({ platformGrantId: result.grantId })],
        );
      });
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ proposal: { id: proposal.id, status: "approved", platformGrantId: result.grantId } });
    } catch {
      // Do not reset to pending: the downstream operation may have succeeded
      // before a network failure. Manual reconciliation is safer than replay.
      await db.query(
        `UPDATE idfinder_staff_grant_proposals SET last_error_code='approval_outcome_unconfirmed' WHERE id=$1::uuid AND status='processing'`,
        [proposal.id],
      ).catch(() => undefined);
      return res.status(502).json({ error: "idfinder_grant_approval_outcome_unconfirmed", proposalId: proposal.id });
    }
  });

  router.get("/admin/idfinder/grant-proposals", requireAnyRole("super_admin"), async (req, res) => {
    if (!db) return res.status(503).json({ error: "idfinder_proposal_storage_unavailable" });
    const principal = req.principal!;
    const activeAdmin = await resolveActiveSuperAdmin(db, principal).catch(() => null);
    if (!activeAdmin) return res.status(403).json({ error: "active_super_admin_membership_required" });
    try {
      const result = await db.query(
        `SELECT id,requester_subject,recipient_subject,grant_payload,grant_payload_sha256,
                status,approver_subject,approval_reason,proposed_at,decided_at,platform_grant_id,last_error_code
           FROM idfinder_staff_grant_proposals
          WHERE organisation_id=$1::uuid
          ORDER BY proposed_at DESC LIMIT 100`,
        [activeAdmin.organisation_id],
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ proposals: result.rows });
    } catch {
      return res.status(503).json({ error: "idfinder_proposals_unavailable" });
    }
  });
  return router;
}
