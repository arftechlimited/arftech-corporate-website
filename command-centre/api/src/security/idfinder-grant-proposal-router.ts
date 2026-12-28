import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { AuthenticatedPrincipal } from "./principal.js";
import { requireAnyRole } from "./authorization.js";
import { createIdFinderGrantPayloadSha256, type IdFinderGrantPayload } from "./idfinder-grant-payload-digest.js";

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
