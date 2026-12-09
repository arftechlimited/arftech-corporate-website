import { randomUUID, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

interface PricingQuery {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>): Promise<T>;
}

const PriceInput = z.object({
  itemKey: z.string().trim().min(1).max(160),
  category: z.enum(["airtime", "data", "other_services"]),
  providerCostKobo: z.number().int().positive().max(100_000_000),
  customerPriceKobo: z.number().int().positive().max(100_000_000).optional(),
}).refine(value => value.customerPriceKobo === undefined || value.customerPriceKobo >= value.providerCostKobo, {
  message: "Customer price cannot be below supplier cost",
}).refine(value => {
  const key = value.itemKey.toLowerCase();
  return value.category === "airtime"
    ? /^airtime:[0-9]{1,3}:[1-9][0-9]{0,7}$/.test(key)
    : value.category === "data" ? /^data:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$/.test(key) : /^service:[a-z0-9_-]+:[a-z0-9][a-z0-9._-]{0,79}$/.test(key);
}, { message: "Item key must be a canonical airtime or data key" });

function secretMatches(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createAirtimeDataPricingRouter(db?: PricingQuery) {
  const router = Router();


  router.get("/admin/airtime-data-pricing/markup-settings", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query<{ category: string; markup_basis_points: number | string; updated_by: string; updated_at: Date | string }>(
        `SELECT category, markup_basis_points, updated_by, updated_at FROM airtime_data_markup_settings ORDER BY category`,
      );
      return res.status(200).json({ settings: result.rows.map(row => ({
        category: row.category, markupPercent: Number(row.markup_basis_points) / 100,
        updatedBy: row.updated_by, updatedAt: new Date(row.updated_at).toISOString(),
      })) });
    } catch { return res.status(503).json({ error: "markup_settings_unavailable" }); }
  });

  router.put("/admin/airtime-data-pricing/markup-settings", requireAnyRole("super_admin"), async (req, res) => {
    const schema = z.object({ settings: z.array(z.object({
      category: z.enum(["airtime", "data", "other_services"]),
      markupPercent: z.number().finite().min(0).max(1000),
    })).length(3) }).refine(value => new Set(value.settings.map(item => item.category)).size === 3);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_markup_settings" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      await db.transaction(async tx => {
        for (const setting of parsed.data.settings) {
          const points = Math.round(setting.markupPercent * 100);
          await tx.query(`INSERT INTO airtime_data_markup_settings (category, markup_basis_points, updated_by)
            VALUES ($1, $2, $3) ON CONFLICT (category) DO UPDATE SET
            markup_basis_points = EXCLUDED.markup_basis_points, updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [setting.category, points, req.principal!.subject]);
          await tx.query(`INSERT INTO airtime_data_markup_setting_history (category, markup_basis_points, changed_by)
            VALUES ($1, $2, $3)`, [setting.category, points, req.principal!.subject]);
        }
      });
      return res.status(200).json({ status: "saved_for_future_proposals" });
    } catch { return res.status(503).json({ error: "markup_settings_save_failed" }); }
  });

  router.get("/admin/airtime-data-pricing", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query(
        `SELECT id, item_key, category, currency, provider_cost_kobo, customer_price_kobo,
                version, status, created_by, approved_by, created_at, approved_at
         FROM airtime_data_price_versions
         ORDER BY item_key, created_at DESC LIMIT 250`,
      );
      return res.status(200).json({ prices: result.rows });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });

  router.post("/admin/airtime-data-pricing", requireAnyRole("super_admin"), async (req, res) => {
    const input = PriceInput.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "invalid_airtime_data_price" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const key = input.data.itemKey.toLowerCase();
      const configured = await db.query<{ markup_basis_points: number | string }>(
        "SELECT markup_basis_points FROM airtime_data_markup_settings WHERE category = $1",
        [input.data.category],
      );
      const setting = configured.rows[0];
      if (!setting) return res.status(409).json({ error: "markup_not_configured_for_category" });
      const basisPoints = Number(setting.markup_basis_points);
      if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 100000) {
        return res.status(503).json({ error: "invalid_saved_markup_setting" });
      }
      const markupKobo = Math.floor((input.data.providerCostKobo * basisPoints + 5000) / 10000);
      const calculatedCustomerPriceKobo = input.data.providerCostKobo + markupKobo;
      if (input.data.customerPriceKobo !== undefined
          && input.data.customerPriceKobo !== calculatedCustomerPriceKobo) {
        return res.status(409).json({ error: "customer_price_does_not_match_saved_markup" });
      }
      if (calculatedCustomerPriceKobo > 100_000_000) {
        return res.status(400).json({ error: "calculated_customer_price_exceeds_limit" });
      }
      const id = randomUUID();
      await db.query(
        `INSERT INTO airtime_data_price_versions
          (id, item_key, category, provider_cost_kobo, customer_price_kobo, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5, $6)`,
        [id, key, input.data.category, input.data.providerCostKobo,
          calculatedCustomerPriceKobo, req.principal!.subject],
      );
      return res.status(201).json({ id, itemKey: key, status: "pending" });
    } catch {
      return res.status(503).json({ error: "pricing_save_failed" });
    }
  });

  router.post("/admin/airtime-data-pricing/:id/approve", requireAnyRole("super_admin"), async (req, res) => {
    const id = z.string().uuid().safeParse(String(req.params.id ?? ""));
    if (!id.success) return res.status(400).json({ error: "invalid_price_version_id" });
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const outcome = await db.transaction(async tx => {
        const pending = await tx.query<{ item_key: string; created_by: string }>(
          `SELECT item_key, created_by FROM airtime_data_price_versions
           WHERE id = $1::uuid AND status = 'pending' FOR UPDATE`, [id.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        if (row.created_by === req.principal!.subject) return "separation_of_duties";
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [row.item_key]);
        const latest = await tx.query<{ next_version: number | string }>(
          "SELECT COALESCE(MAX(version), 0) + 1 AS next_version FROM airtime_data_price_versions WHERE item_key = $1",
          [row.item_key],
        );
        const version = Number(latest.rows[0]?.next_version);
        if (!Number.isSafeInteger(version) || version < 1) throw new Error("invalid_price_version");
        await tx.query(
          `UPDATE airtime_data_price_versions SET status = 'superseded'
           WHERE item_key = $1 AND status = 'approved'`, [row.item_key],
        );
        await tx.query(
          `UPDATE airtime_data_price_versions
           SET status = 'approved', version = $2, approved_by = $3, approved_at = now()
           WHERE id = $1::uuid AND status = 'pending'`,
          [id.data, version, req.principal!.subject],
        );
        return "approved";
      });
      if (outcome === "not_found") return res.status(404).json({ error: "pending_price_not_found" });
      if (outcome === "separation_of_duties") return res.status(403).json({ error: "independent_approval_required" });
      return res.status(200).json({ id: id.data, status: "approved" });
    } catch {
      return res.status(503).json({ error: "pricing_approval_failed" });
    }
  });

  return router;
}

export function createInternalAirtimeDataPricingRouter(db?: PricingQuery, syncSecret?: string) {
  const router = Router();
  router.get("/", async (req, res) => {
    if (!syncSecret || syncSecret.length < 32 || !secretMatches(syncSecret, req.header("x-arftech-pricing-key"))) {
      return res.status(401).json({ error: "invalid_service_pricing_credentials" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query<{
        item_key: string; currency: string; customer_price_kobo: number | string;
        version: number | string; approved_at: Date | string;
      }>(
        `SELECT DISTINCT ON (item_key)
           item_key, currency, customer_price_kobo, version, approved_at
         FROM airtime_data_price_versions
         WHERE status = 'approved'
         ORDER BY item_key, version DESC`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        prices: result.rows.map(row => ({
          item_key: row.item_key,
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
