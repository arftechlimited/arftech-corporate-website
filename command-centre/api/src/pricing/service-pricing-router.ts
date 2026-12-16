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
                status, created_by, approved_by, created_at, approved_at, version, markup_percent_snapshot
         FROM digital_service_price_versions
         ORDER BY service_code, created_at DESC LIMIT 100`,
      );
      return res.status(200).json({ prices: result.rows });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });

  // Super Admin publishes the supplier cost for a service under its category markup.
  // This creates the active category_markup price version directly; no second approval is used.
  router.post("/admin/service-pricing/:serviceCode/cost", requireAnyRole("super_admin"), async (req, res) => {
    const code = serviceCode(String(req.params.serviceCode ?? ""));
    const cost = z.number().int().positive().max(1000000000).safeParse(req.body?.providerCostKobo);
    if (!code.success || !cost.success) return res.status(400).json({ error: "invalid_supplier_cost" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const published = await db.transaction(async (tx) => {
        const service = await tx.query<{ service_code: string; category_code: string; markup_percent: number | string }>(
          `SELECT s.service_code, s.category_code, c.markup_percent
           FROM digital_service_catalog s
           JOIN digital_service_categories c ON c.category_code=s.category_code
           WHERE s.service_code=$1 FOR UPDATE OF c`,
          [code.data],
        );
        const row = service.rows[0];
        if (!row) return null;
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [code.data]);
        const versionResult = await tx.query<{ next_version: number | string }>(
          `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
           FROM digital_service_price_versions WHERE service_code=$1`,
          [code.data],
        );
        const version = Number(versionResult.rows[0]?.next_version ?? 1);
        if (!Number.isSafeInteger(version) || version < 1) throw new Error("invalid_service_price_version");
        await tx.query(
          `UPDATE digital_service_price_versions SET status='superseded'
           WHERE service_code=$1 AND status='approved'`,
          [code.data],
        );
        const id = randomUUID();
        await tx.query(
          `INSERT INTO digital_service_price_versions
           (id,service_code,provider_cost_kobo,customer_price_kobo,pricing_mode,status,created_by,approved_by,approved_at,version,markup_percent_snapshot)
           VALUES ($1::uuid,$2,$3,NULL,'category_markup','approved',$4,$4,now(),$5,$6)`,
          [id, code.data, cost.data, req.principal!.subject, version, Number(row.markup_percent)],
        );
        await tx.query(
          `INSERT INTO digital_service_approval_audit
           (resource_type,resource_code,proposed_by,approved_by,approval_mode,reason)
           VALUES ('service_supplier_cost',$1,$2,$2,'sole_super_admin',$3)`,
          [code.data, req.principal!.subject, "Super Admin published supplier cost; customer price uses published category markup"],
        );
        const customerPriceKobo = Math.round(cost.data * (1 + Number(row.markup_percent) / 100));
        return { id, serviceCode: code.data, providerCostKobo: cost.data, markupPercent: Number(row.markup_percent), customerPriceKobo, version };
      });
      if (!published) return res.status(404).json({ error: "digital_service_not_found" });
      return res.status(200).json({ ...published, status: "published" });
    } catch {
      return res.status(503).json({ error: "supplier_cost_publish_failed" });
    }
  });

  router.post("/admin/service-pricing/:serviceCode", requireAnyRole("super_admin"), async (req, res) => {
    const code = serviceCode(String(req.params.serviceCode ?? ""));
    const input = PriceInput.safeParse(req.body);
    if (!code.success || !input.success) return res.status(400).json({ error: "invalid_service_price" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const id = randomUUID();
      const version = await db.transaction(async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [code.data]);
        const versionResult = await tx.query<{ next_version: number | string }>(
          `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
           FROM digital_service_price_versions WHERE service_code=$1`,
          [code.data],
        );
        const nextVersion = Number(versionResult.rows[0]?.next_version ?? 1);
        if (!Number.isSafeInteger(nextVersion) || nextVersion < 1) throw new Error("invalid_service_price_version");
        await tx.query(
          `INSERT INTO digital_service_price_versions
            (id, service_code, provider_cost_kobo, customer_price_kobo, pricing_mode, created_by, version)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)`,
          [id, code.data, input.data.providerCostKobo, input.data.customerPriceKobo ?? null,
            input.data.pricingMode, req.principal!.subject, nextVersion],
        );
        return nextVersion;
      });
      return res.status(201).json({ id, serviceCode: code.data, pricingMode: input.data.pricingMode, version, status: "pending" });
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
          `SELECT service_code, created_by, pricing_mode FROM digital_service_price_versions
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
          `UPDATE digital_service_price_versions p
           SET status = 'approved', approved_by = $2, approved_at = now(),
               markup_percent_snapshot = CASE WHEN p.pricing_mode='category_markup' THEN (
                 SELECT c.markup_percent FROM digital_service_catalog s
                 JOIN digital_service_categories c ON c.category_code=s.category_code
                 WHERE s.service_code=p.service_code
               ) ELSE NULL END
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

  // Staff receive only the minimum service state needed to request activation.
  // Provider codes, evidence references, costs and approval records remain private.
  router.get("/admin/service-activation-catalog", requireAnyRole("staff"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT s.service_code, s.display_name, s.status,
                s.provider_readiness_status, c.category_code, c.status AS category_status
         FROM digital_service_catalog s
         JOIN digital_service_categories c ON c.category_code = s.category_code
         ORDER BY c.display_name, s.display_name`,
      );
      return res.status(200).json({ services: result.rows });
    } catch {
      return res.status(503).json({ error: "service_activation_catalog_unavailable" });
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
                  'provider_readiness_review_note', s.provider_readiness_review_note,
                  'provider_cost_kobo', (SELECT p.provider_cost_kobo FROM digital_service_price_versions p
                    WHERE p.service_code=s.service_code AND p.status='approved'
                    ORDER BY p.version DESC LIMIT 1),
                  'customer_price_kobo', (SELECT CASE
                    WHEN p.pricing_mode='fixed_override' THEN p.customer_price_kobo
                    WHEN p.pricing_mode='category_markup' THEN ROUND(p.provider_cost_kobo * (1 + p.markup_percent_snapshot / 100.0))::bigint
                    END FROM digital_service_price_versions p
                    WHERE p.service_code=s.service_code AND p.status='approved'
                    ORDER BY p.approved_at DESC LIMIT 1)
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

  // Publish category markup directly from the Super Admin price list.
  // Provider verification and service activation remain separate controls.
  router.post("/admin/service-categories/:categoryCode/markup", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.string().regex(/^[A-Z_]{2,40}$/).safeParse(String(req.params.categoryCode ?? ""));
    const markup = z.number().finite().min(0).max(500).safeParse(req.body?.markupPercent);
    if (!code.success || !markup.success) return res.status(400).json({ error: "invalid_category_markup" });
    if (["BVN_VERIFICATION", "BVN_MODIFICATION", "NIN_VERIFICATION", "NIN_MODIFICATION"].includes(code.data)) {
      return res.status(409).json({ error: "identity_markup_requires_independent_review" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const published = await db.transaction(async (tx) => {
        const current = await tx.query<{ category_code: string; markup_percent: number | string }>(
          `SELECT category_code, markup_percent FROM digital_service_categories WHERE category_code = $1 FOR UPDATE`,
          [code.data],
        );
        if (!current.rows[0]) return null;
        await tx.query(
          `UPDATE digital_service_categories
           SET markup_percent = $2, proposed_markup_percent = NULL, proposed_by = NULL, proposed_at = NULL,
               approved_by = $3, approved_at = now(), updated_at = now()
           WHERE category_code = $1`,
          [code.data, markup.data, req.principal!.subject],
        );
        const affected = await tx.query<{ service_code: string; provider_cost_kobo: number | string }>(
          `SELECT DISTINCT ON (p.service_code) p.service_code, p.provider_cost_kobo
           FROM digital_service_price_versions p
           JOIN digital_service_catalog s ON s.service_code=p.service_code
           WHERE s.category_code=$1 AND p.status='approved' AND p.pricing_mode='category_markup'
           ORDER BY p.service_code, p.version DESC`,
          [code.data],
        );
        for (const service of affected.rows) {
          await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [service.service_code]);
          const versionResult = await tx.query<{ next_version: number | string }>(
            `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
             FROM digital_service_price_versions WHERE service_code=$1`,
            [service.service_code],
          );
          const version = Number(versionResult.rows[0]?.next_version ?? 1);
          if (!Number.isSafeInteger(version) || version < 1) throw new Error("invalid_service_price_version");
          await tx.query(
            `UPDATE digital_service_price_versions SET status='superseded'
             WHERE service_code=$1 AND status='approved'`,
            [service.service_code],
          );
          await tx.query(
            `INSERT INTO digital_service_price_versions
             (id,service_code,provider_cost_kobo,customer_price_kobo,pricing_mode,status,created_by,approved_by,approved_at,version,markup_percent_snapshot)
             VALUES ($1::uuid,$2,$3,NULL,'category_markup','approved',$4,$4,now(),$5,$6)`,
            [randomUUID(), service.service_code, Number(service.provider_cost_kobo), req.principal!.subject, version, markup.data],
          );
        }
        await tx.query(
          `INSERT INTO digital_service_approval_audit
            (resource_type, resource_code, proposed_by, approved_by, approval_mode, reason)
           VALUES ('category_markup', $1, $2, $2, 'sole_super_admin', $3)`,
          [code.data, req.principal!.subject, "Super Admin directly published category markup and versioned affected service prices"],
        );
        return {
          categoryCode: code.data, previousMarkupPercent: Number(current.rows[0].markup_percent),
          markupPercent: markup.data, republishedServices: affected.rows.length,
        };
      });
      if (!published) return res.status(404).json({ error: "service_category_not_found" });
      return res.status(200).json({ ...published, status: "published" });
    } catch {
      return res.status(503).json({ error: "category_markup_publish_failed" });
    }
  });

  // Identity markup changes are proposed first and require an independent Super Admin decision.
  // They never activate the underlying identity service.
  router.post("/admin/service-categories/:categoryCode/propose-markup", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.enum(["BVN_VERIFICATION", "BVN_MODIFICATION", "NIN_VERIFICATION", "NIN_MODIFICATION"])
      .safeParse(String(req.params.categoryCode ?? ""));
    const markup = z.number().finite().min(0).max(500).safeParse(req.body?.markupPercent);
    if (!code.success || !markup.success) return res.status(400).json({ error: "invalid_identity_markup_proposal" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `UPDATE digital_service_categories
         SET proposed_markup_percent=$2, proposed_by=$3, proposed_at=now(), updated_at=now()
         WHERE category_code=$1
           AND proposed_markup_percent IS NULL AND proposed_by IS NULL
         RETURNING category_code, markup_percent, proposed_markup_percent, proposed_by, proposed_at`,
        [code.data, markup.data, req.principal!.subject],
      );
      if (!result.rows[0]) return res.status(409).json({ error: "identity_markup_proposal_already_pending_or_missing" });
      return res.status(202).json({ ...result.rows[0], status: "pending_review" });
    } catch {
      return res.status(503).json({ error: "identity_markup_proposal_failed" });
    }
  });

  router.post("/admin/service-categories/:categoryCode/approve-markup", requireAnyRole("super_admin"), async (req, res) => {
    const code = z.enum(["BVN_VERIFICATION", "BVN_MODIFICATION", "NIN_VERIFICATION", "NIN_MODIFICATION"])
      .safeParse(String(req.params.categoryCode ?? ""));
    const approvalReason = z.string().trim().min(10).max(500).safeParse(req.body?.approvalReason);
    if (!code.success) return res.status(400).json({ error: "invalid_identity_markup_category" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{ markup_percent: number | string; proposed_markup_percent: number | string; proposed_by: string }>(
          `SELECT markup_percent, proposed_markup_percent, proposed_by
           FROM digital_service_categories
           WHERE category_code=$1 AND proposed_markup_percent IS NOT NULL AND proposed_by IS NOT NULL
           FOR UPDATE`,
          [code.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_pending";
        const selfApproval = row.proposed_by === req.principal!.subject;
        if (selfApproval && (soleSuperAdminSubject !== req.principal!.subject || !approvalReason.success)) return "separation_of_duties";
        const markup = Number(row.proposed_markup_percent);
        if (!Number.isFinite(markup) || markup < 0 || markup > 500) throw new Error("invalid_pending_identity_markup");
        await tx.query(
          `UPDATE digital_service_categories
           SET markup_percent=$2, proposed_markup_percent=NULL, proposed_by=NULL, proposed_at=NULL,
               status='approved', approved_by=$3, approved_at=now(), updated_at=now()
           WHERE category_code=$1`,
          [code.data, markup, req.principal!.subject],
        );
        const affected = await tx.query<{ service_code: string; provider_cost_kobo: number | string }>(
          `SELECT DISTINCT ON (p.service_code) p.service_code, p.provider_cost_kobo
           FROM digital_service_price_versions p
           JOIN digital_service_catalog s ON s.service_code=p.service_code
           WHERE s.category_code=$1 AND p.status='approved' AND p.pricing_mode='category_markup'
           ORDER BY p.service_code, p.version DESC`,
          [code.data],
        );
        for (const service of affected.rows) {
          await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [service.service_code]);
          const next = await tx.query<{ next_version: number | string }>(
            `SELECT COALESCE(MAX(version),0)+1 AS next_version
             FROM digital_service_price_versions WHERE service_code=$1`,
            [service.service_code],
          );
          const version = Number(next.rows[0]?.next_version ?? 1);
          if (!Number.isSafeInteger(version) || version < 1) throw new Error("invalid_service_price_version");
          await tx.query(
            `UPDATE digital_service_price_versions SET status='superseded'
             WHERE service_code=$1 AND status='approved'`,
            [service.service_code],
          );
          await tx.query(
            `INSERT INTO digital_service_price_versions
             (id,service_code,provider_cost_kobo,customer_price_kobo,pricing_mode,status,created_by,approved_by,approved_at,version,markup_percent_snapshot)
             VALUES ($1::uuid,$2,$3,NULL,'category_markup','approved',$4,$4,now(),$5,$6)`,
            [randomUUID(), service.service_code, Number(service.provider_cost_kobo), req.principal!.subject, version, markup],
          );
        }
        await tx.query(
          `INSERT INTO digital_service_approval_audit
           (resource_type,resource_code,proposed_by,approved_by,approval_mode,reason)
           VALUES ('identity_service_markup',$1,$2,$3,$4,$5)`,
          [code.data, row.proposed_by, req.principal!.subject,
            selfApproval ? "sole_super_admin" : "independent",
            selfApproval ? approvalReason.data : "Independent Super Admin approval of identity service markup"],
        );
        return { previousMarkupPercent: Number(row.markup_percent), markupPercent: markup, republishedServices: affected.rows.length };
      });
      if (result === "not_pending") return res.status(409).json({ error: "identity_markup_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ categoryCode: code.data, ...result, status: "approved" });
    } catch {
      return res.status(503).json({ error: "identity_markup_approval_failed" });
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
  router.post("/admin/service-catalog/:serviceCode/request-activation", requireAnyRole("staff"), async (req, res) => {
    const code = ServiceCode.safeParse(String(req.params.serviceCode ?? ""));
    if (!code.success) return res.status(400).json({ error: "invalid_service_code" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const actor = await tx.query<{ id: string; organisation_id: string }>(
          `SELECT u.id, m.organisation_id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id
           JOIN organisations o ON o.id=m.organisation_id
           JOIN user_roles r ON r.user_id=u.id AND r.role='staff'
           WHERE u.identity_subject=$1 AND u.is_active=true
             AND m.membership_status='active' AND o.status='active'
           ORDER BY m.created_at LIMIT 1 FOR SHARE`,
          [req.principal!.subject],
        );
        const requester = actor.rows[0];
        if (!requester) throw new Error("activation_staff_membership_required");
        const service = await tx.query<{ service_code: string; display_name: string; provider_code: string; category_code: string; status: string; activation_proposed_by: string | null }>(
          `SELECT s.service_code,s.display_name,s.provider_code,s.category_code,s.status,s.activation_proposed_by
           FROM digital_service_catalog s
           JOIN digital_service_categories c ON c.category_code=s.category_code
           WHERE s.service_code=$1 AND s.provider_code IS NOT NULL
             AND s.provider_readiness_status='verified'
             AND c.status='approved' AND c.approved_at IS NOT NULL
             AND (c.category_code IN ('AIRTIME','DATA') OR EXISTS (
               SELECT 1 FROM digital_service_price_versions p
               WHERE p.service_code=s.service_code AND p.status='approved'
             ))
           FOR UPDATE OF s`,
          [code.data],
        );
        const item = service.rows[0];
        if (!item) return { kind: "not_ready" as const };
        if (item.status === "pending") {
          const existing = await tx.query<{ id: string }>(
            `SELECT id FROM approvals WHERE organisation_id=$1::uuid
             AND resource_type='digital_service_activation' AND resource_id=$2 AND status='pending'
             LIMIT 1`,
            [requester.organisation_id, code.data],
          );
          if (existing.rows[0]) return { kind: "pending" as const, serviceCode: code.data, approvalId: existing.rows[0].id };
          return { kind: "pending_without_approval" as const };
        }
        if (item.status !== "disabled") return { kind: "not_ready" as const };
        const policy = await tx.query<{ approver_roles: string[]; active: boolean }>(
          `SELECT approver_roles,active FROM approval_policies
           WHERE organisation_id=$1::uuid AND approval_type='digital_service_activation' FOR SHARE`,
          [requester.organisation_id],
        );
        if (!policy.rows[0]?.active || !policy.rows[0].approver_roles.includes("super_admin")) {
          throw new Error("activation_approval_policy_missing");
        }
        const stages = await tx.query<{ stage_number: number; approver_roles: string[]; assigned_to_user_id: string | null }>(
          `SELECT stage_number,approver_roles,assigned_to_user_id FROM approval_policy_stages
           WHERE organisation_id=$1::uuid AND approval_type='digital_service_activation'
           ORDER BY stage_number`,
          [requester.organisation_id],
        );
        if (!stages.rows.length || stages.rows.some(stage => !stage.approver_roles.includes("super_admin"))) {
          throw new Error("activation_approval_policy_missing");
        }
        const approvalId = randomUUID();
        await tx.query(
          `UPDATE digital_service_catalog
           SET status='pending',activation_proposed_by=$2,activation_proposed_at=now(),updated_at=now()
           WHERE service_code=$1 AND status='disabled'`,
          [code.data, req.principal!.subject],
        );
        await tx.query(
          `INSERT INTO approvals
           (id,organisation_id,requested_by_user_id,approval_type,resource_type,resource_id,summary)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'digital_service_activation','digital_service_activation',$4,$5)`,
          [approvalId, requester.organisation_id, requester.id, code.data, `${item.display_name} activation · ${item.provider_code}`],
        );
        for (const stage of stages.rows) {
          await tx.query(
            `INSERT INTO approval_stages
             (id,organisation_id,approval_id,stage_number,approver_roles,assigned_to_user_id)
             VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::text[],$6::uuid)`,
            [randomUUID(), requester.organisation_id, approvalId, stage.stage_number, stage.approver_roles, stage.assigned_to_user_id],
          );
        }
        await tx.query(
          `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'submitted',$4::uuid,$5::jsonb)`,
          [randomUUID(), requester.organisation_id, approvalId, requester.id,
            JSON.stringify({ approvalType: "digital_service_activation", serviceCode: code.data })],
        );
        await tx.query(
          `INSERT INTO audit_events
           (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'approval.submitted','digital_service_activation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(), requester.organisation_id, requester.id, code.data, randomUUID(),
            JSON.stringify({ approvalId, providerCode: item.provider_code })],
        );
        return { kind: "created" as const, serviceCode: code.data, status: "pending", approvalId };
      });
      if (result.kind === "not_ready") return res.status(409).json({ error: "provider_or_category_not_ready" });
      if (result.kind === "pending_without_approval") return res.status(409).json({ error: "activation_approval_record_missing" });
      return res.status(202).json(result);
    } catch (error) {
      if (error instanceof Error && error.message === "activation_approval_policy_missing") return res.status(503).json({ error: error.message });
      if (error instanceof Error && error.message === "activation_staff_membership_required") return res.status(403).json({ error: "active_staff_membership_required" });
      return res.status(503).json({ error: "service_activation_request_failed" });
    }
  });

  router.get("/admin/service-activation-requests", requireAnyRole("super_admin"), async (req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT a.id AS approval_id,a.resource_id AS service_code,a.summary,a.created_at,
                s.display_name,s.provider_code,s.category_code,s.activation_proposed_by,
                s.provider_readiness_status,c.markup_percent
         FROM approvals a
         JOIN digital_service_catalog s ON s.service_code=a.resource_id
         JOIN digital_service_categories c ON c.category_code=s.category_code
         WHERE a.organisation_id=$1::uuid
           AND a.resource_type='digital_service_activation' AND a.approval_type='digital_service_activation'
           AND a.status='pending' AND s.status='pending'
         ORDER BY a.created_at ASC`,
        [req.principal!.organisationId],
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ requests: result.rows });
    } catch {
      return res.status(503).json({ error: "service_activation_queue_unavailable" });
    }
  });

  router.post("/admin/service-activation-requests/:approvalId/decision", requireAnyRole("super_admin"), async (req, res) => {
    const approvalId = z.string().uuid().safeParse(String(req.params.approvalId ?? ""));
    const body = z.object({ decision: z.enum(["approved", "rejected"]), note: z.string().trim().min(3).max(2000) }).safeParse(req.body);
    if (!approvalId.success || !body.success) return res.status(400).json({ error: "invalid_service_activation_decision" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const actor = await tx.query<{ id: string; organisation_id: string }>(
          `SELECT u.id,m.organisation_id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id
           JOIN organisations o ON o.id=m.organisation_id
           JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin'
           WHERE u.identity_subject=$1 AND u.is_active=true
             AND m.membership_status='active' AND o.status='active'
           ORDER BY m.created_at LIMIT 1 FOR SHARE`,
          [req.principal!.subject],
        );
        const approver = actor.rows[0];
        if (!approver) throw new Error("activation_super_admin_membership_required");
        const locked = await tx.query<{ id: string; resource_id: string; requested_by_user_id: string; status: string }>(
          `SELECT id,resource_id,requested_by_user_id,status FROM approvals
           WHERE id=$1::uuid AND organisation_id=$2::uuid
             AND resource_type='digital_service_activation' AND approval_type='digital_service_activation'
           FOR UPDATE`,
          [approvalId.data, approver.organisation_id],
        );
        const approval = locked.rows[0];
        if (!approval || approval.status !== "pending") return "not_pending";
        const policy = await tx.query<{ approver_roles: string[]; active: boolean }>(
          `SELECT approver_roles,active FROM approval_policies
           WHERE organisation_id=$1::uuid AND approval_type='digital_service_activation' FOR SHARE`,
          [approver.organisation_id],
        );
        if (!policy.rows[0]?.active || !policy.rows[0].approver_roles.includes("super_admin")) return "policy_unavailable";
        const stage = await tx.query<{ id: string; approver_roles: string[]; assigned_to_user_id: string | null }>(
          `SELECT id,approver_roles,assigned_to_user_id FROM approval_stages
           WHERE organisation_id=$1::uuid AND approval_id=$2::uuid AND decided_at IS NULL
           ORDER BY stage_number LIMIT 1 FOR UPDATE`,
          [approver.organisation_id, approvalId.data],
        );
        const activeStage = stage.rows[0];
        if (!activeStage || !activeStage.approver_roles.includes("super_admin")
            || (activeStage.assigned_to_user_id && activeStage.assigned_to_user_id !== approver.id)) return "stage_authority";
        const service = await tx.query<{ activation_proposed_by: string; provider_code: string }>(
          `SELECT s.activation_proposed_by,s.provider_code FROM digital_service_catalog s
           JOIN digital_service_categories c ON c.category_code=s.category_code
           WHERE s.service_code=$1 AND s.status='pending'
             AND s.provider_code IS NOT NULL AND s.provider_readiness_status='verified'
             AND c.status='approved' AND c.approved_at IS NOT NULL
             AND (c.category_code IN ('AIRTIME','DATA') OR EXISTS (
               SELECT 1 FROM digital_service_price_versions p
               WHERE p.service_code=s.service_code AND p.status='approved'
             ))
           FOR UPDATE OF s`,
          [approval.resource_id],
        );
        const item = service.rows[0];
        if (!item) return "service_not_ready";
        if (body.data.decision === "approved") {
          await tx.query(
            `UPDATE digital_service_catalog SET status='approved',activation_approved_by=$2,
             activation_approved_at=now(),updated_at=now()
             WHERE service_code=$1 AND status='pending'`,
            [approval.resource_id, req.principal!.subject],
          );
        } else {
          await tx.query(
            `UPDATE digital_service_catalog SET status='disabled',activation_proposed_by=NULL,
             activation_proposed_at=NULL,activation_approved_by=NULL,activation_approved_at=NULL,updated_at=now()
             WHERE service_code=$1 AND status='pending'`,
            [approval.resource_id],
          );
        }
        await tx.query(
          `UPDATE approval_stages SET decision=$1,note=$2,decided_by_user_id=$3::uuid,decided_at=now()
           WHERE id=$4::uuid AND decided_at IS NULL`,
          [body.data.decision, body.data.note, approver.id, activeStage.id],
        );
        await tx.query(
          `UPDATE approvals SET status=$1,decision_note=$2,decided_by_user_id=$3::uuid,decided_at=now(),updated_at=now()
           WHERE id=$4::uuid AND status='pending'`,
          [body.data.decision, body.data.note, approver.id, approvalId.data],
        );
        await tx.query(
          `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,note,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::uuid,$6,$7::jsonb)`,
          [randomUUID(), approver.organisation_id, approvalId.data, body.data.decision, approver.id, body.data.note,
            JSON.stringify({ serviceCode: approval.resource_id })],
        );
        await tx.query(
          `INSERT INTO audit_events
           (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4,'digital_service_activation',$5,'success',$6,$7::jsonb)`,
          [randomUUID(), approver.organisation_id, approver.id, `service_activation.${body.data.decision}`,
            approval.resource_id, randomUUID(), JSON.stringify({ approvalId: approvalId.data, note: body.data.note })],
        );
        return body.data.decision;
      });
      if (result === "not_pending") return res.status(409).json({ error: "service_activation_not_pending" });
      if (result === "policy_unavailable") return res.status(503).json({ error: "activation_approval_policy_missing" });
      if (result === "stage_authority") return res.status(403).json({ error: "approval_stage_authority_required" });
      if (result === "service_not_ready") return res.status(409).json({ error: "service_not_ready_or_not_pending" });
      return res.status(200).json({ approvalId: approvalId.data, decision: result });
    } catch (error) {
      if (error instanceof Error && error.message === "activation_super_admin_membership_required") return res.status(403).json({ error: "active_super_admin_membership_required" });
      return res.status(503).json({ error: "service_activation_decision_failed" });
    }
  });

  // Legacy direct activation endpoint is deliberately blocked; all decisions must use the audited Admin queue.
  router.post("/admin/service-catalog/:serviceCode/approve-activation", requireAnyRole("super_admin"), async (_req, res) => {
    return res.status(409).json({ error: "use_admin_service_activation_approval_queue" });
  });




  // NIN Modification is priced per option. Cost proposals require an independent
  // Super Admin approval and never trigger provider verification or activation.
  router.get("/admin/nin-modification-options", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT option_code, display_name, reference_supplier_cost_kobo,
                supplier_cost_kobo, supplier_cost_evidence, supplier_cost_status,
                proposed_supplier_cost_kobo, proposed_supplier_cost_evidence,
                proposed_by, proposed_at, approved_by, approved_at,
                CASE
                  WHEN supplier_cost_status='published'
                    AND EXISTS (SELECT 1 FROM digital_service_categories c
                      WHERE c.category_code='NIN_MODIFICATION'
                        AND c.status='approved' AND c.approved_at IS NOT NULL)
                  THEN ROUND(supplier_cost_kobo * (1 + (
                    SELECT c.markup_percent FROM digital_service_categories c
                    WHERE c.category_code='NIN_MODIFICATION'
                      AND c.status='approved' AND c.approved_at IS NOT NULL
                  ) / 100.0))::bigint
                  ELSE NULL
                END AS customer_price_kobo,
                (SELECT c.markup_percent FROM digital_service_categories c
                 WHERE c.category_code='NIN_MODIFICATION'
                   AND c.status='approved' AND c.approved_at IS NOT NULL) AS pricing_markup_percent
         FROM nin_modification_options ORDER BY option_code`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ options: result.rows });
    } catch {
      return res.status(503).json({ error: "nin_modification_options_unavailable" });
    }
  });

  router.post("/admin/nin-modification-options/:optionCode/propose-cost", requireAnyRole("super_admin"), async (req, res) => {
    const optionCode = z.string().regex(/^(032|033|034|035|036|037|0141|NIN100|NIN1001)$/).safeParse(String(req.params.optionCode ?? ""));
    const input = z.object({
      providerCostKobo: z.number().int().positive().max(100_000_000),
      evidenceReference: z.string().trim().min(3).max(300),
    }).safeParse(req.body);
    if (!optionCode.success || !input.success) return res.status(400).json({ error: "invalid_nin_option_cost_proposal" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `UPDATE nin_modification_options
         SET supplier_cost_status='pending_review', proposed_supplier_cost_kobo=$2,
             proposed_supplier_cost_evidence=$3, proposed_by=$4, proposed_at=now(),
             updated_by=$4, updated_at=now()
         WHERE option_code=$1 AND supplier_cost_status <> 'pending_review'
         RETURNING option_code, display_name, proposed_supplier_cost_kobo,
                   proposed_supplier_cost_evidence, proposed_by, proposed_at, supplier_cost_status`,
        [optionCode.data, input.data.providerCostKobo, input.data.evidenceReference, req.principal!.subject],
      );
      if (!result.rows[0]) return res.status(409).json({ error: "option_missing_or_cost_review_already_pending" });
      return res.status(202).json({ ...result.rows[0], status: "pending_review" });
    } catch {
      return res.status(503).json({ error: "nin_option_cost_proposal_failed" });
    }
  });

  router.post("/admin/nin-modification-options/:optionCode/approve-cost", requireAnyRole("super_admin"), async (req, res) => {
    const optionCode = z.string().regex(/^(032|033|034|035|036|037|0141|NIN100|NIN1001)$/).safeParse(String(req.params.optionCode ?? ""));
    const reason = z.string().trim().min(10).max(500).safeParse(req.body?.approvalReason);
    if (!optionCode.success || !reason.success) return res.status(400).json({ error: "invalid_nin_option_cost_approval" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{
          display_name: string; proposed_supplier_cost_kobo: number | string;
          proposed_supplier_cost_evidence: string; proposed_by: string;
          supplier_cost_kobo: number | string | null; supplier_cost_evidence: string | null;
          supplier_cost_status: string;
        }>(
          `SELECT display_name, proposed_supplier_cost_kobo, proposed_supplier_cost_evidence, proposed_by,
                  supplier_cost_kobo, supplier_cost_evidence, supplier_cost_status
           FROM nin_modification_options
           WHERE option_code=$1 AND supplier_cost_status='pending_review'
           FOR UPDATE`, [optionCode.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_pending";
        if (row.proposed_by === req.principal!.subject) return "separation_of_duties";
        const policy = await tx.query<{ markup_percent: number | string; status: string; approved_at: Date | string | null }>(
          `SELECT markup_percent,status,approved_at FROM digital_service_categories
           WHERE category_code='NIN_MODIFICATION' FOR SHARE`,
        );
        const approvedPolicy = policy.rows[0];
        const cost = Number(row.proposed_supplier_cost_kobo);
        const markup = approvedPolicy?.status === "approved" && approvedPolicy.approved_at
          ? Number(approvedPolicy.markup_percent) : null;
        const customerPrice = markup === null ? null : Math.round(cost * (1 + markup / 100));
        if (row.supplier_cost_status === "published" && row.supplier_cost_kobo !== null) {
          await tx.query(
            `INSERT INTO nin_modification_option_price_audit
             (option_code,event_type,supplier_cost_kobo,customer_price_kobo,markup_percent,evidence_reference,actor_subject,approval_reason)
             VALUES ($1,'supplier_cost_superseded',$2,NULL,NULL,$3,$4,$5)`,
            [optionCode.data, Number(row.supplier_cost_kobo), row.supplier_cost_evidence, req.principal!.subject, reason.data],
          );
        }
        await tx.query(
          `UPDATE nin_modification_options
           SET supplier_cost_kobo=$2, supplier_cost_evidence=$3,
               supplier_cost_status='published', proposed_supplier_cost_kobo=NULL,
               proposed_supplier_cost_evidence=NULL, proposed_by=NULL, proposed_at=NULL,
               approved_by=$4, approved_at=now(), customer_price_kobo=$5,
               pricing_markup_percent=$6, updated_by=$4, updated_at=now()
           WHERE option_code=$1 AND supplier_cost_status='pending_review'`,
          [optionCode.data, cost, row.proposed_supplier_cost_evidence, req.principal!.subject, customerPrice, markup],
        );
        await tx.query(
          `INSERT INTO nin_modification_option_price_audit
           (option_code,event_type,supplier_cost_kobo,customer_price_kobo,markup_percent,evidence_reference,actor_subject,approval_reason)
           VALUES ($1,'supplier_cost_published',$2,$3,$4,$5,$6,$7)`,
          [optionCode.data, cost, customerPrice, markup, row.proposed_supplier_cost_evidence, req.principal!.subject, reason.data],
        );
        return { optionCode: optionCode.data, providerCostKobo: cost, markupPercent: markup, customerPriceKobo: customerPrice };
      });
      if (result === "not_pending") return res.status(409).json({ error: "nin_option_cost_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ ...result, status: "published" });
    } catch {
      return res.status(503).json({ error: "nin_option_cost_approval_failed" });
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
        service_code: string; currency: string; customer_price_kobo: number | string; approved_at: Date | string; version: number | string;
      }>(
        `SELECT DISTINCT ON (p.service_code) p.service_code, p.currency,
                CASE
                  WHEN p.pricing_mode = 'fixed_override' THEN p.customer_price_kobo
                  WHEN p.pricing_mode = 'category_markup' THEN
                    ROUND(p.provider_cost_kobo * (1 + p.markup_percent_snapshot / 100.0))::bigint
                END AS customer_price_kobo,
                p.approved_at, p.version
         FROM digital_service_price_versions p
         INNER JOIN digital_service_catalog s ON s.service_code = p.service_code
         INNER JOIN digital_service_categories c ON c.category_code = s.category_code
         WHERE p.status = 'approved' AND s.status = 'approved'
           AND s.provider_code IS NOT NULL AND s.provider_readiness_status = 'verified'
           AND c.status = 'approved' AND c.approved_at IS NOT NULL
           AND (p.pricing_mode = 'fixed_override'
             OR (p.pricing_mode = 'category_markup' AND p.markup_percent_snapshot IS NOT NULL))
         ORDER BY p.service_code, p.version DESC`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        prices: result.rows.map((row) => ({
          service_code: row.service_code,
          currency: row.currency,
          customer_price_kobo: Number(row.customer_price_kobo),
          version: Number(row.version),
          approved_at: new Date(row.approved_at).toISOString(),
        })),
      });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });
  return router;
}
