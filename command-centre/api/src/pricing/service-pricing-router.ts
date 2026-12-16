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




  // Per-option NIN/BVN printing catalogue. Percentage markup is independent per option.
  router.get("/admin/identity-printing-options", requireAnyRole("staff", "super_admin"), async (req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const isAdmin = req.principal!.roles.includes("super_admin");
      const result = await db.query(
        `SELECT o.id, o.service_family, o.provider_field_code, o.display_name, o.description,
                o.provider_status, o.is_available, o.supplier_cost_kobo,
                o.supplier_cost_evidence_reference, o.supplier_cost_verified_at,
                (SELECT m.proposed_markup_percent FROM identity_printing_markup_proposals m
                 WHERE m.option_id=o.id AND m.status='approved'
                 ORDER BY m.decided_at DESC LIMIT 1) AS approved_markup_percent,
                (SELECT m.proposed_markup_percent FROM identity_printing_markup_proposals m
                 WHERE m.option_id=o.id AND m.status='pending'
                 ORDER BY m.proposed_at DESC LIMIT 1) AS pending_markup_percent,
                (SELECT m.id FROM identity_printing_markup_proposals m
                 WHERE m.option_id=o.id AND m.status='pending'
                 ORDER BY m.proposed_at DESC LIMIT 1) AS pending_proposal_id,
                (SELECT m.proposed_by FROM identity_printing_markup_proposals m
                 WHERE m.option_id=o.id AND m.status='pending'
                 ORDER BY m.proposed_at DESC LIMIT 1) AS pending_proposed_by,
                CASE WHEN o.supplier_cost_kobo IS NOT NULL AND (
                  SELECT m.proposed_markup_percent FROM identity_printing_markup_proposals m
                  WHERE m.option_id=o.id AND m.status='approved'
                  ORDER BY m.decided_at DESC LIMIT 1
                ) IS NOT NULL THEN ROUND(o.supplier_cost_kobo * (
                  1 + (SELECT m.proposed_markup_percent FROM identity_printing_markup_proposals m
                       WHERE m.option_id=o.id AND m.status='approved'
                       ORDER BY m.decided_at DESC LIMIT 1) / 100.0
                ))::bigint ELSE NULL END AS calculated_customer_price_kobo
         FROM identity_printing_options o
         ORDER BY o.service_family, o.display_name`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ options: result.rows.map(row => isAdmin ? row : ({
        id: row.id, service_family: row.service_family, provider_field_code: row.provider_field_code,
        display_name: row.display_name, description: row.description, provider_status: row.provider_status,
        is_available: row.is_available, approved_markup_percent: row.approved_markup_percent,
        pending_markup_percent: row.pending_markup_percent, pending_proposal_id: row.pending_proposal_id, pending_proposed_by: row.pending_proposed_by,
        calculated_customer_price_kobo: row.calculated_customer_price_kobo,
        supplier_cost_verified: row.supplier_cost_kobo != null
      })) });
    } catch {
      return res.status(503).json({ error: "identity_printing_options_unavailable" });
    }
  });

  router.post("/admin/identity-printing-options", requireAnyRole("super_admin"), async (req, res) => {
    const input = z.object({
      serviceFamily: z.enum(["NIN", "BVN"]),
      providerFieldCode: z.string().trim().min(1).max(40),
      displayName: z.string().trim().min(2).max(120),
      description: z.string().trim().max(500).optional(),
      evidenceReference: z.string().url().max(1000)
    }).safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "invalid_identity_printing_option" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const id = randomUUID();
      await db.transaction(async tx => {
        await tx.query(
          `INSERT INTO identity_printing_options
           (id,service_family,provider_field_code,display_name,description,provider_evidence_reference,created_by)
           VALUES ($1::uuid,$2,$3,$4,$5,$6,$7)`,
          [id,input.data.serviceFamily,input.data.providerFieldCode,input.data.displayName,
            input.data.description ?? null,input.data.evidenceReference,req.principal!.subject]
        );
        await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,actor_subject,evidence_reference,reason)
           VALUES ($1::uuid,$2::uuid,'option_created',$3,$4,'Option added for provider verification; unavailable by default')`,
          [randomUUID(),id,req.principal!.subject,input.data.evidenceReference]
        );
      });
      return res.status(201).json({ id, status: "unverified", available: false });
    } catch {
      return res.status(409).json({ error: "identity_printing_option_create_failed_or_duplicate" });
    }
  });

  router.post("/admin/identity-printing-options/:optionId/supplier-cost", requireAnyRole("super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.optionId ?? ""));
    const cost = z.number().int().positive().max(100_000_000).safeParse(req.body?.supplierCostKobo);
    const evidence = z.string().url().max(1000).safeParse(req.body?.evidenceReference);
    if (!id.success || !cost.success || !evidence.success) return res.status(400).json({ error: "verified_supplier_cost_and_evidence_required" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async tx => {
        const option = await tx.query<{ id: string; provider_status: string }>(
          "SELECT id,provider_status FROM identity_printing_options WHERE id=$1::uuid FOR UPDATE",[id.data]
        );
        if (!option.rows[0] || option.rows[0].provider_status !== "verified") return false;
        await tx.query(
          `UPDATE identity_printing_options SET supplier_cost_kobo=$2,
             supplier_cost_evidence_reference=$3,supplier_cost_verified_by=$4,
             supplier_cost_verified_at=now(),updated_at=now() WHERE id=$1::uuid`,
          [id.data,cost.data,evidence.data,req.principal!.subject]
        );
        const approved = await tx.query<{ markup: number | string }>(
          `SELECT proposed_markup_percent AS markup FROM identity_printing_markup_proposals
           WHERE option_id=$1::uuid AND status='approved' ORDER BY decided_at DESC LIMIT 1`,[id.data]
        );
        const markup = approved.rows[0]?.markup == null ? null : Number(approved.rows[0].markup);
        const calculated = markup == null ? null : Math.round(cost.data * (1 + markup / 100));
        await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,supplier_cost_kobo,markup_percent,calculated_customer_price_kobo,actor_subject,evidence_reference,reason)
           VALUES ($1::uuid,$2::uuid,'supplier_cost_verified',$3,$4,$5,$6,$7,'Evidence-backed supplier cost update')`,
          [randomUUID(),id.data,cost.data,markup,calculated,req.principal!.subject,evidence.data]
        );
        if (calculated != null) await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,supplier_cost_kobo,markup_percent,calculated_customer_price_kobo,actor_subject,evidence_reference,reason)
           VALUES ($1::uuid,$2::uuid,'customer_price_recalculated',$3,$4,$5,$6,$7,'Recalculated using the existing approved markup')`,
          [randomUUID(),id.data,cost.data,markup,calculated,req.principal!.subject,evidence.data]
        );
        return true;
      });
      if (!result) return res.status(409).json({ error: "provider_option_must_be_verified_first" });
      return res.status(200).json({ id: id.data, status: "supplier_cost_verified" });
    } catch {
      return res.status(503).json({ error: "identity_printing_supplier_cost_update_failed" });
    }
  });

  router.post("/admin/identity-printing-options/:optionId/markup/propose", requireAnyRole("staff", "super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.optionId ?? ""));
    const markup = z.number().min(0).max(500).safeParse(req.body?.markupPercent);
    if (!id.success || !markup.success) return res.status(400).json({ error: "invalid_identity_printing_markup" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async tx => {
        const option = await tx.query<{ id: string; provider_status: string; supplier_cost_kobo: number | string | null }>(
          "SELECT id,provider_status,supplier_cost_kobo FROM identity_printing_options WHERE id=$1::uuid FOR UPDATE",[id.data]
        );
        if (!option.rows[0] || option.rows[0].provider_status !== "verified" || option.rows[0].supplier_cost_kobo == null) return "not_ready";
        const inserted = await tx.query<{ id: string }>(
          `INSERT INTO identity_printing_markup_proposals
           (id,option_id,proposed_markup_percent,proposed_by)
           VALUES ($1::uuid,$2::uuid,$3,$4)
           ON CONFLICT (option_id) WHERE status='pending' DO NOTHING RETURNING id`,
          [randomUUID(),id.data,markup.data,req.principal!.subject]
        );
        const proposalId = inserted.rows[0]?.id;
        if (!proposalId) return "pending";
        await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,supplier_cost_kobo,markup_percent,actor_subject,reason)
           VALUES ($1::uuid,$2::uuid,'markup_proposed',$3,$4,$5,'Staff proposed an option-specific markup percentage')`,
          [randomUUID(),id.data,Number(option.rows[0].supplier_cost_kobo),markup.data,req.principal!.subject]
        );
        return proposalId;
      });
      if (result === "not_ready") return res.status(409).json({ error: "provider_option_and_supplier_cost_must_be_verified" });
      if (result === "pending") return res.status(409).json({ error: "identity_printing_markup_already_pending" });
      return res.status(202).json({ id: result, status: "pending" });
    } catch {
      return res.status(503).json({ error: "identity_printing_markup_proposal_failed" });
    }
  });

  router.post("/admin/identity-printing-options/markup/:proposalId/decision", requireAnyRole("super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.proposalId ?? ""));
    const decision = z.enum(["approve","reject"]).safeParse(req.body?.decision);
    const reason = z.string().trim().min(10).max(500).safeParse(req.body?.reason);
    if (!id.success || !decision.success || !reason.success) return res.status(400).json({ error: "invalid_identity_printing_markup_decision" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async tx => {
        const pending = await tx.query<{ option_id: string; proposed_by: string; proposed_markup_percent: number | string }>(
          `SELECT option_id,proposed_by,proposed_markup_percent FROM identity_printing_markup_proposals
           WHERE id=$1::uuid AND status='pending' FOR UPDATE`,[id.data]
        );
        const row = pending.rows[0];
        if (!row) return "not_pending";
        if (row.proposed_by === req.principal!.subject) return "separation_of_duties";
        const status = decision.data === "approve" ? "approved" : "rejected";
        await tx.query(
          `UPDATE identity_printing_markup_proposals SET status=$2,decided_by=$3,decided_at=now(),decision_reason=$4
           WHERE id=$1::uuid AND status='pending'`,
          [id.data,status,req.principal!.subject,reason.data]
        );
        const option = await tx.query<{ supplier_cost_kobo: number | string | null }>(
          "SELECT supplier_cost_kobo FROM identity_printing_options WHERE id=$1::uuid",[row.option_id]
        );
        const cost = option.rows[0]?.supplier_cost_kobo == null ? null : Number(option.rows[0].supplier_cost_kobo);
        const markupValue = Number(row.proposed_markup_percent);
        const calculated = status === "approved" && cost != null ? Math.round(cost * (1 + markupValue / 100)) : null;
        await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,supplier_cost_kobo,markup_percent,calculated_customer_price_kobo,actor_subject,reason)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8)`,
          [randomUUID(),row.option_id,status === "approved" ? "markup_approved" : "markup_rejected",cost,markupValue,calculated,req.principal!.subject,reason.data]
        );
        if (status === "approved" && calculated != null) await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,supplier_cost_kobo,markup_percent,calculated_customer_price_kobo,actor_subject,reason)
           VALUES ($1::uuid,$2::uuid,'customer_price_recalculated',$3,$4,$5,$6,'Markup approval recalculated the option customer price')`,
          [randomUUID(),row.option_id,cost,markupValue,calculated,req.principal!.subject]
        );
        return status;
      });
      if (result === "not_pending") return res.status(409).json({ error: "identity_printing_markup_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ id: id.data, status: result });
    } catch {
      return res.status(503).json({ error: "identity_printing_markup_decision_failed" });
    }
  });

  router.post("/admin/identity-printing-options/:optionId/provider-decision", requireAnyRole("super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.optionId ?? ""));
    const decision = z.enum(["verify","reject"]).safeParse(req.body?.decision);
    const reason = z.string().trim().min(10).max(500).safeParse(req.body?.reason);
    if (!id.success || !decision.success || !reason.success) return res.status(400).json({ error: "invalid_provider_option_decision" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async tx => {
        const current = await tx.query<{ id: string }>("SELECT id FROM identity_printing_options WHERE id=$1::uuid FOR UPDATE",[id.data]);
        if (!current.rows[0]) return false;
        const status = decision.data === "verify" ? "verified" : "rejected";
        await tx.query("UPDATE identity_printing_options SET provider_status=$2,is_available=false,updated_at=now() WHERE id=$1::uuid",[id.data,status]);
        await tx.query(
          `INSERT INTO identity_printing_option_audit
           (id,option_id,event_type,actor_subject,evidence_reference,reason)
           SELECT $1::uuid,$2::uuid,$3,$4,provider_evidence_reference,$5
           FROM identity_printing_options WHERE id=$2::uuid`,
          [randomUUID(),id.data,status==="verified"?"provider_verified":"provider_rejected",req.principal!.subject,reason.data]
        );
        return true;
      });
      if (!result) return res.status(404).json({ error: "identity_printing_option_not_found" });
      return res.status(200).json({ id:id.data, providerStatus:decision.data==="verify"?"verified":"rejected", available:false });
    } catch {
      return res.status(503).json({ error: "provider_option_decision_failed" });
    }
  });

  router.get("/admin/identity-printing-options/:optionId/history", requireAnyRole("staff","super_admin"), async (req,res) => {
    const id=z.string().uuid().safeParse(String(req.params.optionId??""));
    if(!id.success)return res.status(400).json({error:"invalid_identity_printing_option_id"});
    if(!db)return res.status(503).json({error:"pricing_data_source_not_configured"});
    try{
      const audit=await db.query(
        `SELECT event_type,supplier_cost_kobo,markup_percent,calculated_customer_price_kobo,
                actor_subject,evidence_reference,reason,created_at
         FROM identity_printing_option_audit WHERE option_id=$1::uuid ORDER BY created_at DESC LIMIT 100`,[id.data]
      );
      const proposals=await db.query(
        `SELECT id,proposed_markup_percent,status,proposed_by,proposed_at,decided_by,decided_at,decision_reason
         FROM identity_printing_markup_proposals WHERE option_id=$1::uuid ORDER BY proposed_at DESC LIMIT 100`,[id.data]
      );
      res.setHeader("Cache-Control","no-store");
      return res.status(200).json({audit:audit.rows,proposals:proposals.rows});
    }catch{return res.status(503).json({error:"identity_printing_option_history_unavailable"});}
  });

  // Legacy family-wide fixed-price proposals are disabled; prices must be option-specific percentages.
  // NIN/BVN slip printing uses an independent customer-price approval workflow.
  // This is intentionally separate from verification, modification and provider activation.
  router.get("/admin/identity-printing-prices", requireAnyRole("staff", "super_admin"), async (_req, res) => {
    return res.status(410).json({ error: "use_option_specific_identity_printing_markup" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT p.id, p.service_code, p.proposed_customer_price_kobo,
                p.previous_customer_price_kobo, p.status, p.proposed_by, p.proposed_at,
                p.decided_by, p.decided_at, p.decision_reason,
                (SELECT a.proposed_customer_price_kobo FROM identity_printing_price_proposals a
                 WHERE a.service_code=p.service_code AND a.status='approved'
                 ORDER BY a.decided_at DESC LIMIT 1) AS current_customer_price_kobo
         FROM identity_printing_price_proposals p
         WHERE p.service_code IN ('NIN_SLIP','BVN_SLIP')
         ORDER BY p.proposed_at DESC LIMIT 100`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ proposals: result.rows });
    } catch {
      return res.status(503).json({ error: "identity_printing_prices_unavailable" });
    }
  });

  router.post("/admin/identity-printing-prices/:serviceCode/propose", requireAnyRole("staff", "super_admin"), async (req, res) => {
    return res.status(410).json({ error: "fixed_family_price_proposals_disabled" });
    const code = z.enum(["NIN_SLIP", "BVN_SLIP"]).safeParse(String(req.params.serviceCode ?? ""));
    const price = z.number().int().positive().max(100_000_000).safeParse(req.body?.customerPriceKobo);
    if (!code.success || !price.success) return res.status(400).json({ error: "invalid_identity_printing_price_proposal" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const current = await tx.query<{ current_price: number | string | null }>(
          `SELECT proposed_customer_price_kobo AS current_price
           FROM identity_printing_price_proposals
           WHERE service_code=$1 AND status='approved'
           ORDER BY decided_at DESC LIMIT 1`, [code.data],
        );
        const inserted = await tx.query<{ id: string }>(
          `INSERT INTO identity_printing_price_proposals
           (id,service_code,proposed_customer_price_kobo,previous_customer_price_kobo,proposed_by)
           VALUES ($1::uuid,$2,$3,$4,$5)
           ON CONFLICT (service_code) WHERE status='pending' DO NOTHING
           RETURNING id`,
          [randomUUID(), code.data, price.data,
            current.rows[0]?.current_price == null ? null : Number(current.rows[0].current_price),
            req.principal!.subject],
        );
        const proposalId = inserted.rows[0]?.id;
        if (!proposalId) return null;
        await tx.query(
          `INSERT INTO identity_printing_price_audit
           (id,proposal_id,service_code,event_type,customer_price_kobo,actor_subject)
           VALUES ($1::uuid,$2::uuid,$3,'proposal_submitted',$4,$5)`,
          [randomUUID(), proposalId, code.data, price.data, req.principal!.subject],
        );
        return proposalId;
      });
      if (!result) return res.status(409).json({ error: "identity_printing_proposal_already_pending" });
      return res.status(202).json({ id: result, serviceCode: code.data, status: "pending" });
    } catch {
      return res.status(503).json({ error: "identity_printing_proposal_failed" });
    }
  });

  router.post("/admin/identity-printing-prices/:proposalId/decision", requireAnyRole("super_admin"), async (req, res) => {
    return res.status(410).json({ error: "fixed_family_price_decisions_disabled" });
    const id = z.string().uuid().safeParse(String(req.params.proposalId ?? ""));
    const decision = z.enum(["approve", "reject"]).safeParse(req.body?.decision);
    const reason = z.string().trim().min(10).max(500).safeParse(req.body?.reason);
    if (!id.success || !decision.success || !reason.success) {
      return res.status(400).json({ error: "invalid_identity_printing_price_decision" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.transaction(async (tx) => {
        const pending = await tx.query<{ proposed_by: string; service_code: string; proposed_customer_price_kobo: number | string }>(
          `SELECT proposed_by,service_code,proposed_customer_price_kobo FROM identity_printing_price_proposals
           WHERE id=$1::uuid AND status='pending' FOR UPDATE`, [id.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_pending";
        if (row.proposed_by === req.principal!.subject) return "separation_of_duties";
        const eventType = decision.data === "approve" ? "proposal_approved" : "proposal_rejected";
        await tx.query(
          `UPDATE identity_printing_price_proposals
           SET status=$2,decided_by=$3,decided_at=now(),decision_reason=$4
           WHERE id=$1::uuid AND status='pending'`,
          [id.data, decision.data === "approve" ? "approved" : "rejected",
            req.principal!.subject, reason.data],
        );
        await tx.query(
          `INSERT INTO identity_printing_price_audit
           (id,proposal_id,service_code,event_type,customer_price_kobo,actor_subject,reason)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7)`,
          [randomUUID(), id.data, row.service_code, eventType,
            Number(row.proposed_customer_price_kobo), req.principal!.subject, reason.data],
        );
        return decision.data;
      });
      if (result === "not_pending") return res.status(409).json({ error: "identity_printing_proposal_not_pending" });
      if (result === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ id: id.data, decision: result });
    } catch {
      return res.status(503).json({ error: "identity_printing_price_decision_failed" });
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
