import { randomUUID, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

interface PricingDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>): Promise<T>;
}
const ServiceCode = z.string().regex(/^[A-Z0-9_]{2,60}$/);
const PriceInput = z.object({
  providerCostKobo: z.number().int().positive().max(100_000_000),
  pricingMode: z.enum(["category_markup", "fixed_override"]).default("fixed_override"),
  customerPriceKobo: z.number().int().positive().max(100_000_000).optional(),
}).refine((price) => price.pricingMode === "category_markup"
  ? price.customerPriceKobo === undefined
  : price.customerPriceKobo !== undefined && price.customerPriceKobo >= price.providerCostKobo, {
  message: "Category markup requires no fixed price; fixed override must be at least supplier cost",
});
const serviceCode = (value: string) => ServiceCode.safeParse(value);
function secretMatches(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createServicePricingRouter(db?: PricingDatabase, syncSecret?: string, soleSuperAdminSubject?: string) {
  const router = Router();

  router.get("/admin/service-pricing", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT id, service_code, currency, provider_cost_kobo, customer_price_kobo, pricing_mode,
                status, created_by, approved_by, created_at, approved_at
         FROM digital_service_price_versions
         ORDER BY service_code, created_at DESC LIMIT 100`,
      );
      return res.status(200).json({ prices: result.rows });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });

  router.post("/admin/service-pricing/:serviceCode", requireAnyRole("super_admin"), async (req, res) => {
    const code = serviceCode(String(req.params.serviceCode ?? ""));
    const input = PriceInput.safeParse(req.body);
    if (!code.success || !input.success) return res.status(400).json({ error: "invalid_service_price" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const id = randomUUID();
      await db.query(
        `INSERT INTO digital_service_price_versions
          (id, service_code, provider_cost_kobo, customer_price_kobo, pricing_mode, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5, $6)`,
        [id, code.data, input.data.providerCostKobo, input.data.customerPriceKobo ?? null,
          input.data.pricingMode, req.principal!.subject],
      );
      return res.status(201).json({ id, serviceCode: code.data, pricingMode: input.data.pricingMode, status: "pending" });
    } catch {
      return res.status(503).json({ error: "pricing_save_failed" });
    }
  });

  router.post("/admin/service-pricing/:id/approve", requireAnyRole("super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.id ?? ""));
    if (!id.success) return res.status(400).json({ error: "invalid_price_version_id" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const approved = await db.transaction(async (tx) => {
        const pending = await tx.query<{ service_code: string; created_by: string }>(
          `SELECT service_code, created_by FROM digital_service_price_versions
           WHERE id = $1::uuid AND status = 'pending' FOR UPDATE`, [id.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        if (row.created_by === req.principal!.subject) return "separation_of_duties";
        // Serialize approvals per service so concurrent approvals cannot leave two current prices.
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [row.service_code]);
        await tx.query(
          `UPDATE digital_service_price_versions SET status = 'superseded'
           WHERE service_code = $1 AND status = 'approved'`, [row.service_code],
        );
        await tx.query(
          `UPDATE digital_service_price_versions
           SET status = 'approved', approved_by = $2, approved_at = now()
           WHERE id = $1::uuid AND status = 'pending'`, [id.data, req.principal!.subject],
        );
        return "approved";
      });
      if (approved === "not_found") return res.status(404).json({ error: "pending_price_not_found" });
      if (approved === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ id: id.data, status: "approved" });
    } catch {
      return res.status(503).json({ error: "pricing_approval_failed" });
    }
  });


  // Category markup is proposed and independently approved. It is not a provider
  // activation switch and does not itself publish a customer-facing service.
  router.get("/admin/service-approval-audit", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT id, resource_type, resource_code, proposed_by, approved_by,
                approval_mode, reason, decided_at
         FROM digital_service_approval_audit
         ORDER BY decided_at DESC LIMIT 100`,
      );
      return res.status(200).json({ decisions: result.rows });
    } catch {
      return res.status(503).json({ error: "service_approval_audit_unavailable" });
    }
  });

  router.get("/admin/service-categories", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT c.category_code, c.display_name, c.description, c.markup_percent,
                c.status, c.proposed_markup_percent, c.proposed_by, c.proposed_at,
                c.approved_by, c.approved_at,
                COALESCE(json_agg(json_build_object(
                  'service_code', s.service_code, 'display_name', s.display_name,
                  'status', s.status, 'provider_code', s.provider_code,
                  'provider_readiness_status', s.provider_readiness_status,
                  'provider_readiness_proposed_by', s.provider_readiness_proposed_by,
                  'provider_readiness_proposed_at', s.provider_readiness_proposed_at,
                  'provider_evidence_reference', s.provider_evidence_reference,
                  'provider_readiness_verified_by', s.provider_readiness_verified_by,
                  'provider_readiness_verified_at', s.provider_readiness_verified_at,
                  'provider_readiness_review_note', s.provider_readiness_review_note
                ) ORDER BY s.display_name) FILTER (WHERE s.service_code IS NOT NULL), '[]'::json) AS services
         FROM digital_service_categories c
         LEFT JOIN digital_service_catalog s ON s.category_code = c.category_code
         GROUP BY c.category_code ORDER BY c.display_name`,
      );
      return res.status(200).json({ categories: result.rows });
    } catch {
      return res.status(503).json({ error: "service_categories_unavailable" });
    }
  });

  router.post("/admin/service-categories/:categoryCode/markup", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.string().regex(/^[A-Z_]{2,40}$/).safeParse(String(req.params.categoryCode ?? ""));
    const markup = z.number().finite().min(0).max(500).safeParse(req.body?.markupPercent);
    if (!code.success || !markup.success) return res.status(400).json({ error: "invalid_category_markup" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `UPDATE digital_service_categories
         SET proposed_markup_percent = $2, proposed_by = $3, proposed_at = now(),
             status = CASE WHEN status = 'approved' THEN 'approved' ELSE 'pending' END, updated_at = now()
         WHERE category_code = $1
         RETURNING category_code, proposed_markup_percent, status`,
        [code.data, markup.data, req.principal!.subject],
      );
      if (!result.rows[0]) return res.status(404).json({ error: "service_category_not_found" });
      return res.status(201).json({ ...result.rows[0] });
    } catch {
      return res.status(503).json({ error: "category_markup_proposal_failed" });
    }
  });

  router.post("/admin/service-categories/:categoryCode/approve", requireAnyRole("super_admin"), async (req, res) => {
    const approvalReason = z.string().trim().min(10).max(500).safeParse(req.body?.approvalReason);
    const code = z.string().regex(/^[A-Z_]{2,40}$/).safeParse(String(req.params.categoryCode ?? ""));
    if (!code.success) return res.status(400).json({ error: "invalid_service_category" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{ proposed_by: string }>(
          `SELECT proposed_by FROM digital_service_categories
           WHERE category_code = $1 AND proposed_markup_percent IS NOT NULL FOR UPDATE`, [code.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        const isSelfApproval = row.proposed_by === req.principal!.subject;
        if (isSelfApproval && (soleSuperAdminSubject !== req.principal!.subject || !approvalReason.success)) return "separation_of_duties";
        // Category markup approval must be performed by a different super administrator.
        // Keep the proposal pending until an independent reviewer approves it.
        await tx.query(
          `UPDATE digital_service_categories
           SET markup_percent = proposed_markup_percent, proposed_markup_percent = NULL,
               status = 'approved', approved_by = $2, approved_at = now(),
               updated_at = now()
           WHERE category_code = $1 AND proposed_markup_percent IS NOT NULL`,
          [code.data, req.principal!.subject],
        );
        await tx.query(
          `INSERT INTO digital_service_approval_audit
            (resource_type, resource_code, proposed_by, approved_by, approval_mode, reason)
           VALUES ('category_markup', $1, $2, $3, $4, $5)`,
          [code.data, row.proposed_by, req.principal!.subject, isSelfApproval ? "sole_super_admin" : "independent",
            isSelfApproval ? approvalReason.data : "Independent super-admin approval"],
        );
        return "approved";
      });
      if (result === "not_found") return res.status(404).json({ error: "pending_category_markup_not_found" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });

      return res.status(200).json({ categoryCode: code.data, status: "approved" });
    } catch {
      return res.status(503).json({ error: "category_markup_approval_failed" });
    }
  });


  // Provider verification is a two-person review. Evidence may be an internal
  // contract/onboarding record identifier or an official supplier documentation URL;
  // never store credentials or identity numbers in this field.
  router.post("/admin/service-catalog/:serviceCode/request-provider-review", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.string().regex(/^[A-Z0-9_]{2,60}$/).safeParse(String(req.params.serviceCode ?? ""));
    const providerCode = z.string().trim().min(2).max(80).regex(/^[A-Za-z0-9_.-]+$/).safeParse(req.body?.providerCode);
    const evidenceReference = z.string().trim().min(3).max(300).safeParse(req.body?.evidenceReference);
    if (!code.success || !providerCode.success || !evidenceReference.success) {
      return res.status(400).json({ error: "invalid_provider_review_request" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `UPDATE digital_service_catalog
         SET provider_code = $2, provider_readiness_status = 'pending_review',
             provider_readiness_proposed_by = $3, provider_readiness_proposed_at = now(),
             provider_evidence_reference = $4,
             provider_readiness_rejected_by = NULL, provider_readiness_rejected_at = NULL,
             provider_readiness_review_note = NULL, updated_at = now()
         WHERE service_code = $1 AND status = 'disabled'
           AND provider_readiness_status IN ('unverified','rejected')
         RETURNING service_code, provider_code, provider_readiness_status,
                   provider_readiness_proposed_at`,
        [code.data, providerCode.data, req.principal!.subject, evidenceReference.data],
      );
      if (!result.rows[0]) return res.status(409).json({ error: "service_not_eligible_for_provider_review" });
      return res.status(202).json(result.rows[0]);
    } catch {
      return res.status(503).json({ error: "provider_review_request_failed" });
    }
  });

  router.post("/admin/service-catalog/:serviceCode/approve-provider-review", requireAnyRole("super_admin"), async (req, res) => {
    const approvalReason = z.string().trim().min(10).max(500).safeParse(req.body?.approvalReason);
    const code = z.string().regex(/^[A-Z0-9_]{2,60}$/).safeParse(String(req.params.serviceCode ?? ""));
    if (!code.success) return res.status(400).json({ error: "invalid_service_code" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{ provider_readiness_proposed_by: string }>(
          `SELECT provider_readiness_proposed_by FROM digital_service_catalog
           WHERE service_code = $1 AND status = 'disabled'
             AND provider_readiness_status = 'pending_review'
           FOR UPDATE`, [code.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        const isSelfApproval = row.provider_readiness_proposed_by === req.principal!.subject;
        if (isSelfApproval && (soleSuperAdminSubject !== req.principal!.subject || !approvalReason.success)) return "separation_of_duties";
        await tx.query(
          `UPDATE digital_service_catalog
           SET provider_readiness_status = 'verified',
               provider_readiness_verified_by = $2, provider_readiness_verified_at = now(),
               provider_readiness_review_note = NULL, updated_at = now()
           WHERE service_code = $1 AND status = 'disabled'
             AND provider_readiness_status = 'pending_review'`,
          [code.data, req.principal!.subject],
        );
        await tx.query(
          `INSERT INTO digital_service_approval_audit
            (resource_type, resource_code, proposed_by, approved_by, approval_mode, reason)
           VALUES ('provider_verification', $1, $2, $3, $4, $5)`,
          [code.data, row.provider_readiness_proposed_by, req.principal!.subject,
            isSelfApproval ? "sole_super_admin" : "independent",
            isSelfApproval ? approvalReason.data : "Independent super-admin verification"],
        );
        return "verified";
      });
      if (result === "not_found") return res.status(409).json({ error: "provider_review_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ serviceCode: code.data, providerReadinessStatus: "verified" });
    } catch {
      return res.status(503).json({ error: "provider_review_approval_failed" });
    }
  });

  router.post("/admin/service-catalog/:serviceCode/reject-provider-review", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.string().regex(/^[A-Z0-9_]{2,60}$/).safeParse(String(req.params.serviceCode ?? ""));
    const note = z.string().trim().min(3).max(500).safeParse(req.body?.note);
    if (!code.success || !note.success) return res.status(400).json({ error: "invalid_provider_review_rejection" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{ provider_readiness_proposed_by: string }>(
          `SELECT provider_readiness_proposed_by FROM digital_service_catalog
           WHERE service_code = $1 AND status = 'disabled'
             AND provider_readiness_status = 'pending_review'
           FOR UPDATE`, [code.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        if (row.provider_readiness_proposed_by === req.principal!.subject) return "separation_of_duties";
        await tx.query(
          `UPDATE digital_service_catalog
           SET provider_readiness_status = 'rejected',
               provider_readiness_rejected_by = $2, provider_readiness_rejected_at = now(),
               provider_readiness_review_note = $3, updated_at = now()
           WHERE service_code = $1 AND status = 'disabled'
             AND provider_readiness_status = 'pending_review'`,
          [code.data, req.principal!.subject, note.data],
        );
        return "rejected";
      });
      if (result === "not_found") return res.status(409).json({ error: "provider_review_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ serviceCode: code.data, providerReadinessStatus: "rejected" });
    } catch {
      return res.status(503).json({ error: "provider_review_rejection_failed" });
    }
  });

  // Service activation is independent from category markup approval.
  // AIRTIME uses its approved zero-markup policy; DATA uses the approved category
  // markup against live supplier costs. Other services require an approved price version.
  router.post("/admin/service-catalog/:serviceCode/request-activation", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.string().regex(/^[A-Z0-9_]{2,60}$/).safeParse(String(req.params.serviceCode ?? ""));
    if (!code.success) return res.status(400).json({ error: "invalid_service_code" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `UPDATE digital_service_catalog s
         SET status = 'pending', activation_proposed_by = $2, activation_proposed_at = now(), updated_at = now()
         FROM digital_service_categories c
         WHERE s.service_code = $1 AND s.category_code = c.category_code
           AND s.status = 'disabled' AND s.provider_code IS NOT NULL
           AND s.provider_readiness_status = 'verified' AND c.status = 'approved'
           AND c.approved_at IS NOT NULL
           AND (
             c.category_code IN ('AIRTIME', 'DATA')
             OR EXISTS (
               SELECT 1 FROM digital_service_price_versions p
               WHERE p.service_code = s.service_code AND p.status = 'approved'
             )
           )
         RETURNING s.service_code, s.status`,
        [code.data, req.principal!.subject],
      );
      if (!result.rows[0]) return res.status(409).json({ error: "provider_or_category_not_ready" });
      return res.status(202).json(result.rows[0]);
    } catch {
      return res.status(503).json({ error: "service_activation_request_failed" });
    }
  });

  router.post("/admin/service-catalog/:serviceCode/approve-activation", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.string().regex(/^[A-Z0-9_]{2,60}$/).safeParse(String(req.params.serviceCode ?? ""));
    if (!code.success) return res.status(400).json({ error: "invalid_service_code" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{ activation_proposed_by: string }>(
          `SELECT s.activation_proposed_by FROM digital_service_catalog s
           INNER JOIN digital_service_categories c ON c.category_code = s.category_code
           WHERE s.service_code = $1 AND s.status = 'pending'
             AND s.provider_code IS NOT NULL AND s.provider_readiness_status = 'verified'
             AND c.status = 'approved' AND c.approved_at IS NOT NULL
             AND (
               c.category_code IN ('AIRTIME', 'DATA')
               OR EXISTS (
                 SELECT 1 FROM digital_service_price_versions p
                 WHERE p.service_code = s.service_code AND p.status = 'approved'
               )
             )
           FOR UPDATE OF s`, [code.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        if (row.activation_proposed_by === req.principal!.subject) return "separation_of_duties";
        await tx.query(
          `UPDATE digital_service_catalog
           SET status = 'approved', activation_approved_by = $2,
               activation_approved_at = now(), updated_at = now()
           WHERE service_code = $1 AND status = 'pending'`,
          [code.data, req.principal!.subject],
        );
        return "approved";
      });
      if (result === "not_found") return res.status(409).json({ error: "service_not_ready_or_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ serviceCode: code.data, status: "approved" });
    } catch {
      return res.status(503).json({ error: "service_activation_approval_failed" });
    }
  });



  return router;
}


export function createInternalServicePricingRouter(db?: PricingDatabase, syncSecret?: string) {
  const router = Router();
  router.get("/", async (req, res) => {
    if (!syncSecret || !secretMatches(syncSecret, req.header("x-arftech-pricing-key"))) {
      return res.status(401).json({ error: "invalid_service_pricing_credentials" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query<{
        service_code: string; currency: string; customer_price_kobo: number | string; approved_at: Date | string;
      }>(
        `SELECT DISTINCT ON (p.service_code) p.service_code, p.currency,
                CASE
                  WHEN p.pricing_mode = 'fixed_override' THEN p.customer_price_kobo
                  WHEN p.pricing_mode = 'category_markup' THEN
                    ROUND(p.provider_cost_kobo * (1 + c.markup_percent / 100.0))::bigint
                END AS customer_price_kobo,
                p.approved_at
         FROM digital_service_price_versions p
         INNER JOIN digital_service_catalog s ON s.service_code = p.service_code
         INNER JOIN digital_service_categories c ON c.category_code = s.category_code
         WHERE p.status = 'approved' AND s.status = 'approved'
           AND s.provider_code IS NOT NULL AND s.provider_readiness_status = 'verified'
           AND c.status = 'approved' AND c.approved_at IS NOT NULL
           AND (p.pricing_mode = 'fixed_override'
             OR (p.pricing_mode = 'category_markup' AND c.markup_percent IS NOT NULL))
         ORDER BY p.service_code, p.approved_at DESC`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        prices: result.rows.map((row) => ({
          service_code: row.service_code,
          currency: row.currency,
          customer_price_kobo: Number(row.customer_price_kobo),
          approved_at: new Date(row.approved_at).toISOString(),
        })),
      });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });
  return router;
}
