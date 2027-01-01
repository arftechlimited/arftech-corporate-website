import { Router } from "express";
import { z } from "zod";
import { requireAuthenticated, requireAnyRole } from "../security/authorization.js";
import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";
import { PostgresIdFinderGrantProposalRepository } from "./postgres-grant-proposal-repository.js";
import { createIdFinderGrantApprovalCapability, createIdFinderGrantRevocationCapability, createIdFinderPersistedGrantSha256 } from "./grant-approval-capability.js";

const GrantInputSchema = z.object({
  staffSubject: z.string().trim().min(1).max(160),
  permission: z.enum([
    "idfinder.policy.read",
    "idfinder.workflow_metadata.read",
    "idfinder.consent_support.read",
    "idfinder.reconciliation_queue.read",
    "idfinder.reconciliation_evidence.record",
    "idfinder.reconciliation_evidence.review",
  ]),
  customerSubject: z.string().trim().min(1).max(160).nullable().optional(),
  reason: z.string().trim().min(3).max(500),
  approvalReference: z.string().trim().min(1).max(160),
  effectiveAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
}).strict();

const CreateProposalSchema = z.object({
  grant: GrantInputSchema,
  summary: z.string().trim().min(3).max(500),
}).strict();

const DecideSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().min(3).max(2000),
}).strict();

function statusFor(error: unknown): number {
  const code = error instanceof Error ? error.message : "";
  if (code.includes("super_admin_required") || code.includes("active_super_admin_required")) return 403;
  if (code.includes("not_actionable") || code.includes("digest_mismatch") ||
      code.includes("requires_two") || code.includes("requester_cannot") ||
      code.includes("stage_not_actionable") || code.includes("stage_race") ||
      code.includes("link_mismatch") || code.includes("stage_sequence_invalid") ||
      code.includes("stage_approvers_must_be_distinct") || code.includes("assigned_approver_ineligible") ||
      code.includes("approver_reserved_for_other_stage") || code.includes("conflicted_approver") ||
      code.includes("identity_conflict") || code.includes("requester_is_grant_recipient")) return 409;
  if (code.includes("invalid") || code.includes("expired")) return 400;
  return 503;
}

export function createIdFinderGrantProposalRouter(
  database?: ApprovalDatabase,
  options: {
    capabilityKey?: string;
    dispatchCapability?: (action: "create" | "revoke", capability: unknown) => Promise<Response>;
    inspectGrant?: (grantId: string, organisationId: string) => Promise<{ grant: any; grantSha256: string }>;
  } = {},
) {
  const router = Router();
  const repository = database ? new PostgresIdFinderGrantProposalRepository(database) : undefined;

  router.post("/idfinder/grant-proposals", requireAuthenticated, requireAnyRole("super_admin"), async (req, res) => {
    if (!repository) {
      res.status(503).json({ error: "idfinder_grant_repository_not_configured" });
      return;
    }
    if (!req.principal?.organisationId) {
      res.status(403).json({ error: "organisation_scope_required" });
      return;
    }
    const parsed = CreateProposalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_idfinder_grant_proposal" });
      return;
    }
    try {
      const proposal = await repository.create({
        organisationId: req.principal.organisationId,
        actorSubject: req.principal.subject,
        roles: req.principal.roles,
      }, parsed.data);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ proposal });
    } catch (error) {
      res.status(statusFor(error)).json({ error: "idfinder_grant_proposal_creation_failed" });
    }
  });

  router.post("/idfinder/grant-revocation-proposals", requireAuthenticated, requireAnyRole("super_admin"), async (req, res) => {
    if (!repository || typeof options.inspectGrant !== "function") {
      res.status(503).json({ error: "idfinder_grant_inspection_not_configured" });
      return;
    }
    if (!req.principal?.organisationId) {
      res.status(403).json({ error: "organisation_scope_required" });
      return;
    }
    const parsed = z.object({
      grantId: z.string().uuid(),
      reason: z.string().trim().min(3).max(500),
      approvalReference: z.string().trim().min(1).max(160),
      summary: z.string().trim().min(3).max(500),
    }).strict().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_idfinder_grant_revocation_proposal" });
      return;
    }
    try {
      const inspected = await options.inspectGrant(parsed.data.grantId, req.principal.organisationId);
      const calculated = createIdFinderPersistedGrantSha256(inspected.grant);
      if (!calculated || calculated !== inspected.grantSha256 ||
          inspected.grant.id !== parsed.data.grantId ||
          inspected.grant.organisationId !== req.principal.organisationId) {
        res.status(409).json({ error: "idfinder_grant_inspection_integrity_failed" });
        return;
      }
      const proposal = await repository.createRevocation({
        organisationId: req.principal.organisationId,
        actorSubject: req.principal.subject,
        roles: req.principal.roles,
      }, {
        grant: inspected.grant,
        grantSha256: calculated,
        reason: parsed.data.reason,
        approvalReference: parsed.data.approvalReference,
        summary: parsed.data.summary,
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ proposal });
    } catch (error) {
      res.status(statusFor(error)).json({ error: "idfinder_grant_revocation_proposal_creation_failed" });
    }
  });

  router.post("/approvals/:approvalId/idfinder-decision", requireAuthenticated, requireAnyRole("super_admin"), async (req, res) => {
    if (!repository) {
      res.status(503).json({ error: "idfinder_grant_repository_not_configured" });
      return;
    }
    if (!req.principal?.organisationId) {
      res.status(403).json({ error: "organisation_scope_required" });
      return;
    }
    if (!z.string().uuid().safeParse(req.params.approvalId).success) {
      res.status(400).json({ error: "invalid_approval_id" });
      return;
    }
    const parsed = DecideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_idfinder_grant_decision" });
      return;
    }
    try {
      const result = await repository.decide({
        organisationId: req.principal.organisationId,
        actorSubject: req.principal.subject,
        roles: req.principal.roles,
      }, req.params.approvalId, parsed.data);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ result });
    } catch (error) {
      res.status(statusFor(error)).json({ error: "idfinder_grant_decision_failed" });
    }
  });


  router.post("/approvals/:approvalId/idfinder-revocation-decision", requireAuthenticated, requireAnyRole("super_admin"), async (req, res) => {
    if (!repository || !req.principal?.organisationId) {
      res.status(503).json({ error: "idfinder_grant_repository_not_configured" });
      return;
    }
    if (!z.string().uuid().safeParse(req.params.approvalId).success) {
      res.status(400).json({ error: "invalid_approval_id" });
      return;
    }
    const parsed = DecideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_idfinder_grant_revocation_decision" });
      return;
    }
    try {
      const result = await repository.decideRevocation({
        organisationId: req.principal.organisationId,
        actorSubject: req.principal.subject,
        roles: req.principal.roles,
      }, req.params.approvalId, parsed.data);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ result });
    } catch (error) {
      res.status(statusFor(error)).json({ error: "idfinder_grant_revocation_decision_failed" });
    }
  });

  router.post("/approvals/:approvalId/idfinder-revoke", requireAuthenticated, requireAnyRole("super_admin"), async (req, res) => {
    if (!repository || !req.principal?.organisationId) {
      res.status(503).json({ error: "idfinder_grant_repository_not_configured" });
      return;
    }
    if (!z.string().uuid().safeParse(req.params.approvalId).success) {
      res.status(400).json({ error: "invalid_approval_id" });
      return;
    }
    if (typeof options.capabilityKey !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(options.capabilityKey) ||
        typeof options.dispatchCapability !== "function") {
      res.status(503).json({ error: "idfinder_grant_revocation_dispatch_not_configured" });
      return;
    }
    try {
      const scope = {
        organisationId: req.principal.organisationId,
        actorSubject: req.principal.subject,
        roles: req.principal.roles,
      };
      const evidence = await repository.getApprovedRevocationEvidence(scope, req.params.approvalId);
      const capability = createIdFinderGrantRevocationCapability(evidence, options.capabilityKey);
      if (!capability) {
        res.status(503).json({ error: "idfinder_grant_revocation_capability_creation_failed" });
        return;
      }
      const dispatched = await options.dispatchCapability("revoke", capability);
      if (!dispatched.ok) {
        res.status(503).json({ error: "idfinder_grant_revocation_dispatch_unavailable" });
        return;
      }
      const result = await dispatched.json() as { revoked?: boolean; grantId?: string };
      if (result.revoked !== true || result.grantId !== evidence.grantId) {
        res.status(503).json({ error: "idfinder_grant_revocation_dispatch_unconfirmed" });
        return;
      }
      const consumed = await repository.markRevocationConsumed(scope, req.params.approvalId);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ revocation: { grantId: evidence.grantId, status: consumed.status } });
    } catch (error) {
      res.status(statusFor(error)).json({ error: "idfinder_grant_revocation_failed" });
    }
  });

  // Issuance is a separate retryable action after the two-stage approval has
  // committed. The opaque capability is dispatched only over the private
  // Worker service binding and is never returned to the browser.
  router.post("/approvals/:approvalId/idfinder-issue", requireAuthenticated, requireAnyRole("super_admin"), async (req, res) => {
    if (!repository) {
      res.status(503).json({ error: "idfinder_grant_repository_not_configured" });
      return;
    }
    if (!req.principal?.organisationId) {
      res.status(403).json({ error: "organisation_scope_required" });
      return;
    }
    if (!z.string().uuid().safeParse(req.params.approvalId).success) {
      res.status(400).json({ error: "invalid_approval_id" });
      return;
    }
    if (typeof options.capabilityKey !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(options.capabilityKey) ||
        typeof options.dispatchCapability !== "function") {
      res.status(503).json({ error: "idfinder_grant_issuer_not_configured" });
      return;
    }
    try {
      const scope = {
        organisationId: req.principal.organisationId,
        actorSubject: req.principal.subject,
        roles: req.principal.roles,
      };
      const evidence = await repository.getApprovedCapabilityEvidence(scope, req.params.approvalId);
      const capability = createIdFinderGrantApprovalCapability(evidence, options.capabilityKey);
      if (!capability) {
        res.status(503).json({ error: "idfinder_grant_capability_creation_failed" });
        return;
      }
      const dispatched = await options.dispatchCapability("create", capability);
      if (!dispatched.ok) {
        res.status(503).json({ error: "idfinder_grant_dispatch_unavailable" });
        return;
      }
      const result = await dispatched.json() as { created?: boolean; grantId?: string; permission?: string; expiresAt?: string };
      if (result.created !== true || !z.string().uuid().safeParse(result.grantId).success) {
        res.status(503).json({ error: "idfinder_grant_dispatch_unconfirmed" });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        grant: {
          id: result.grantId,
          permission: result.permission,
          expiresAt: result.expiresAt,
        },
      });
    } catch (error) {
      res.status(statusFor(error)).json({ error: "idfinder_grant_issuance_failed" });
    }
  });

  return router;
}
