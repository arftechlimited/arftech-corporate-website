import { Router } from "express";
import { z } from "zod";
import { requireAuthenticated, requireAnyRole } from "../security/authorization.js";
import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";
import { PostgresIdFinderGrantProposalRepository } from "./postgres-grant-proposal-repository.js";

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
      code.includes("approver_reserved_for_other_stage")) return 409;
  if (code.includes("invalid") || code.includes("expired")) return 400;
  return 503;
}

export function createIdFinderGrantProposalRouter(database?: ApprovalDatabase) {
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

  return router;
}
