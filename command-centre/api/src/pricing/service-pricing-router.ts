import { randomUUID, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

interface PricingDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>): Promise<T>;
}
const ServiceCode = z.enum(["NIN_VERIFICATION", "BVN_VERIFICATION"]);
const PriceInput = z.object({
  providerCostKobo: z.number().int().positive().max(100_000_000),
  customerPriceKobo: z.number().int().positive().max(100_000_000),
}).refine((price) => price.customerPriceKobo >= price.providerCostKobo, {
  message: "Customer price cannot be below supplier cost",
});
const serviceCode = (value: string) => ServiceCode.safeParse(value);
function secretMatches(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createServicePricingRouter(db?: PricingDatabase, syncSecret?: string) {
  const router = Router();

  router.get("/admin/service-pricing", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT id, service_code, currency, provider_cost_kobo, customer_price_kobo,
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
          (id, service_code, provider_cost_kobo, customer_price_kobo, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5)`,
        [id, code.data, input.data.providerCostKobo, input.data.customerPriceKobo, req.principal!.subject],
      );
      return res.status(201).json({ id, serviceCode: code.data, status: "pending" });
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




  // Item-level proposals cover airtime amounts, data bundles, and approved catalogue items.
  router.get("/admin/service-item-pricing", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT id, item_key, currency, provider_cost_kobo, customer_price_kobo,
                status, created_by, approved_by, created_at, approved_at
         FROM digital_service_item_price_versions
         ORDER BY item_key, created_at DESC LIMIT 500`,
      );
      return res.status(200).json({ prices: result.rows });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });

  router.post("/admin/service-item-pricing/:itemKey/proposals", requireAnyRole("super_admin"), async (req, res) => {
    const itemKey = z.string().min(1).max(180).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/).safeParse(String(req.params.itemKey ?? ""));
    const input = PriceInput.safeParse(req.body);
    if (!itemKey.success || !input.success) return res.status(400).json({ error: "invalid_service_item_price" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const id = randomUUID();
      await db.query(
        `INSERT INTO digital_service_item_price_versions
          (id, item_key, provider_cost_kobo, customer_price_kobo, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5)`,
        [id, itemKey.data, input.data.providerCostKobo, input.data.customerPriceKobo, req.principal!.subject],
      );
      return res.status(201).json({ id, itemKey: itemKey.data, status: "pending" });
    } catch {
      return res.status(503).json({ error: "pricing_save_failed" });
    }
  });

  router.post("/admin/service-item-pricing/versions/:id/approve", requireAnyRole("super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.id ?? ""));
    if (!id.success) return res.status(400).json({ error: "invalid_price_version_id" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const approved = await db.transaction(async (tx) => {
        const pending = await tx.query<{ item_key: string; created_by: string }>(
          `SELECT item_key, created_by FROM digital_service_item_price_versions
           WHERE id = $1::uuid AND status = 'pending' FOR UPDATE`, [id.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        if (row.created_by === req.principal!.subject) return "separation_of_duties";
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`item:${row.item_key}`]);
        await tx.query(
          `UPDATE digital_service_item_price_versions SET status = 'superseded'
           WHERE item_key = $1 AND status = 'approved'`, [row.item_key],
        );
        await tx.query(
          `UPDATE digital_service_item_price_versions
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
      const [identityResult, itemResult] = await Promise.all([
        db.query<{
          service_code: string; currency: string; customer_price_kobo: number | string; approved_at: Date | string;
        }>(
          `SELECT DISTINCT ON (service_code) service_code, currency, customer_price_kobo, approved_at
           FROM digital_service_price_versions
           WHERE status = 'approved'
           ORDER BY service_code, approved_at DESC`,
        ),
        db.query<{
          item_key: string; currency: string; customer_price_kobo: number | string; approved_at: Date | string;
        }>(
          `SELECT DISTINCT ON (item_key) item_key, currency, customer_price_kobo, approved_at
           FROM digital_service_item_price_versions
           WHERE status = 'approved'
           ORDER BY item_key, approved_at DESC`,
        ),
      ]);
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        prices: [
          ...identityResult.rows.map((row) => ({
            service_code: row.service_code,
            currency: row.currency,
            customer_price_kobo: Number(row.customer_price_kobo),
            approved_at: new Date(row.approved_at).toISOString(),
          })),
          ...itemResult.rows.map((row) => ({
            itemKey: row.item_key,
            currency: row.currency,
            sellingPriceMinor: Number(row.customer_price_kobo),
            approved_at: new Date(row.approved_at).toISOString(),
          })),
        ],
      });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });
  return router;
}
