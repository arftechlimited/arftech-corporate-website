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
  category: z.enum(["airtime", "data", "sme_data"]),
  providerCostKobo: z.number().int().positive().max(100_000_000),
  customerPriceKobo: z.number().int().positive().max(100_000_000).optional(),
}).refine(value => value.customerPriceKobo === undefined || value.customerPriceKobo >= value.providerCostKobo, {
  message: "Customer price cannot be below supplier cost",
}).refine(value => {
  const key = value.itemKey.toLowerCase();
  return value.category === "airtime"
    ? /^airtime:(?:100|101|102|103):[1-9][0-9]{0,7}$/.test(key)
    : value.category === "data" ? /^data:(?:mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$/.test(key) : value.category === "sme_data" && /^sme-data:(?:mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$/.test(key);
}, { message: "Item key must be a canonical airtime or data key" });

type MarkupOverride = { category: "airtime" | "data" | "sme_data"; scopeType: "network" | "item"; scopeKey: string; markupPercent: number };
function validOverride(category: MarkupOverride["category"], scopeType: MarkupOverride["scopeType"], scopeKey: string): boolean {
  if (scopeType === "item") return category === "airtime"
    ? /^airtime:(?:100|101|102|103):[1-9][0-9]{0,7}$/.test(scopeKey)
    : category === "data" ? /^data:(?:mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$/.test(scopeKey)
    : category === "sme_data" && /^sme-data:(?:mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$/.test(scopeKey);
  if (scopeType === "network") return category === "airtime" ? ["100", "101", "102", "103"].includes(scopeKey) : category === "data" ? ["mtn-data", "airtel-data", "glo-data", "etisalat-data"].includes(scopeKey) : category === "sme_data" && ["mtn", "airtel", "glo", "9mobile"].includes(scopeKey);
  return false;
}
function scopeForItem(itemKey: string) {
  return { network: itemKey.split(":")[1] };
}

function secretMatches(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

let smeDataSyncInFlight = false;
let smeDataSyncCompleted = false;

export function createAirtimeDataPricingRouter(
  db?: PricingQuery,
  syncSecret?: string,
  platformFetch: typeof fetch = fetch,
) {
  const router = Router();

  router.get("/admin/airtime-data-pricing/markup-settings", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query<{ category: string; markup_basis_points: number | string; updated_by: string; updated_at: Date | string }>(
        `SELECT category, markup_basis_points, updated_by, updated_at FROM airtime_data_markup_settings ORDER BY category`,
      );
      return res.status(200).json({ settings: [
        { category: "airtime", markupPercent: 0, updatedBy: "system:fixed-zero-airtime-policy", updatedAt: new Date(0).toISOString(), fixed: true },
        ...result.rows.filter(row => row.category !== "airtime").map(row => ({
          category: row.category, markupPercent: Number(row.markup_basis_points) / 100,
          updatedBy: row.updated_by, updatedAt: new Date(row.updated_at).toISOString(),
        })),
      ] });
    } catch { return res.status(503).json({ error: "markup_settings_unavailable" }); }
  });

  router.put("/admin/airtime-data-pricing/markup-settings", requireAnyRole("super_admin"), async (req, res) => {
    const schema = z.object({ settings: z.array(z.object({
      category: z.enum(["data", "sme_data"]),
      markupPercent: z.number().finite().min(0).max(1000),
    })).min(1).max(2) }).refine(value => new Set(value.settings.map(item => item.category)).size === value.settings.length);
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

  router.get("/admin/airtime-data-pricing/markup-overrides", requireAnyRole("super_admin"), async (_req, res) => {
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const result = await db.query<{ category: string; scope_type: string; scope_key: string; markup_basis_points: number | string; updated_by: string; updated_at: Date | string }>("SELECT category, scope_type, scope_key, markup_basis_points, updated_by, updated_at FROM airtime_data_markup_overrides ORDER BY category, scope_type, scope_key");
      return res.status(200).json({ overrides: result.rows.map((row: any) => ({
        category: row.category, scopeType: row.scope_type, scopeKey: row.scope_key,
        markupPercent: Number(row.markup_basis_points) / 100, updatedBy: row.updated_by,
        updatedAt: new Date(row.updated_at).toISOString(),
      })) });
    } catch { return res.status(503).json({ error: "markup_overrides_unavailable" }); }
  });

  router.put("/admin/airtime-data-pricing/markup-overrides", requireAnyRole("super_admin"), async (req, res) => {
    const schema = z.object({
      category: z.enum(["data", "sme_data"]),
      scopeType: z.enum(["network", "item"]),
      scopeKey: z.string().trim().min(1).max(160).transform(value => value.toLowerCase()),
      markupPercent: z.number().finite().min(0).max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !validOverride(parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey)) {
      return res.status(400).json({ error: "invalid_markup_override_scope" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const points = Math.round(parsed.data.markupPercent * 100);
      await db.transaction(async tx => {
        await tx.query(`INSERT INTO airtime_data_markup_overrides (category, scope_type, scope_key, markup_basis_points, updated_by)
          VALUES ($1,$2,$3,$4,$5) ON CONFLICT (category, scope_type, scope_key) DO UPDATE SET
          markup_basis_points=EXCLUDED.markup_basis_points, updated_by=EXCLUDED.updated_by, updated_at=now()`,
          [parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey, points, req.principal!.subject]);
        await tx.query(`INSERT INTO airtime_data_markup_override_history (category, scope_type, scope_key, markup_basis_points, changed_by)
          VALUES ($1,$2,$3,$4,$5)`,
          [parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey, points, req.principal!.subject]);
      });
      return res.status(200).json({ status: "override_saved_for_future_proposals" });
    } catch { return res.status(503).json({ error: "markup_override_save_failed" }); }
  });


  router.delete("/admin/airtime-data-pricing/markup-overrides", requireAnyRole("super_admin"), async (req, res) => {
    const schema = z.object({
      category: z.enum(["data", "sme_data"]),
      scopeType: z.enum(["network", "item"]),
      scopeKey: z.string().trim().min(1).max(160).transform(value => value.toLowerCase()),
    });
    const parsed = schema.safeParse(req.query);
    if (!parsed.success || !validOverride(parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey)) {
      return res.status(400).json({ error: "invalid_markup_override_scope" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const removed = await db.transaction(async tx => {
        const current = await tx.query<{ markup_basis_points: number | string }>(
          `SELECT markup_basis_points FROM airtime_data_markup_overrides
           WHERE category=$1 AND scope_type=$2 AND scope_key=$3 FOR UPDATE`,
          [parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey],
        );
        if (!current.rows[0]) return false;
        await tx.query(
          `DELETE FROM airtime_data_markup_overrides WHERE category=$1 AND scope_type=$2 AND scope_key=$3`,
          [parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey],
        );
        await tx.query(
          `INSERT INTO airtime_data_markup_override_history
           (category, scope_type, scope_key, markup_basis_points, changed_by, action)
           VALUES ($1,$2,$3,$4,$5,'deleted')`,
          [parsed.data.category, parsed.data.scopeType, parsed.data.scopeKey,
            Number(current.rows[0].markup_basis_points), req.principal!.subject],
        );
        return true;
      });
      if (!removed) return res.status(404).json({ error: "markup_override_not_found" });
      return res.status(200).json({ status: "override_removed_category_rate_will_apply" });
    } catch { return res.status(503).json({ error: "markup_override_remove_failed" }); }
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
      if (input.data.category === "airtime") {
        const faceValueKobo = input.data.providerCostKobo;
        if (input.data.customerPriceKobo !== undefined && input.data.customerPriceKobo !== faceValueKobo) {
          return res.status(409).json({ error: "airtime_price_must_equal_face_value" });
        }
        const id = randomUUID();
        const version = await db.transaction(async tx => {
          await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
          const latest = await tx.query<{ next_version: number | string }>(
            "SELECT COALESCE(MAX(version), 0) + 1 AS next_version FROM airtime_data_price_versions WHERE item_key = $1", [key],
          );
          const nextVersion = Number(latest.rows[0]?.next_version);
          if (!Number.isSafeInteger(nextVersion) || nextVersion < 1) throw new Error("invalid_price_version");
          await tx.query("UPDATE airtime_data_price_versions SET status = 'superseded' WHERE item_key = $1 AND status = 'approved'", [key]);
          await tx.query(
            `INSERT INTO airtime_data_price_versions
              (id, item_key, category, provider_cost_kobo, customer_price_kobo, version, status, created_by, approved_by, approved_at)
             VALUES ($1::uuid, $2, 'airtime', $3, $3, $4, 'approved', $5, 'system:fixed-zero-airtime-policy', now())`,
            [id, key, faceValueKobo, nextVersion, req.principal!.subject],
          );
          return nextVersion;
        });
        return res.status(201).json({ id, itemKey: key, category: "airtime", customerPriceKobo: faceValueKobo, version, status: "approved", approvalMode: "automatic_fixed_zero_markup" });
      }
      const scopes = scopeForItem(key);
      const override = await db.query<{ markup_basis_points: number | string }>(
        `SELECT markup_basis_points FROM airtime_data_markup_overrides
         WHERE category = $1 AND (
           (scope_type = 'item' AND scope_key = $2) OR
           (scope_type = 'network' AND scope_key = $3)
         )
         ORDER BY CASE scope_type WHEN 'item' THEN 1 WHEN 'network' THEN 2 ELSE 3 END
         LIMIT 1`,
        [input.data.category, key, scopes.network],
      );
      const configured = override.rows[0] ? { rows: override.rows } : await db.query<{ markup_basis_points: number | string }>(
        "SELECT markup_basis_points FROM airtime_data_markup_settings WHERE category = $1", [input.data.category],
      );
      const setting = configured.rows[0];
      if (!setting) return res.status(409).json({ error: "markup_not_configured_for_category_or_override" });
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
        const pending = await tx.query<{ item_key: string; created_by: string; category: string }>(
          `SELECT item_key, created_by, category FROM airtime_data_price_versions
           WHERE id = $1::uuid AND status = 'pending' FOR UPDATE`, [id.data],
        );
        const row = pending.rows[0];
        if (!row) return "not_found";
        if (row.category === "airtime") return "airtime_auto_approval";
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
      if (outcome === "airtime_auto_approval") return res.status(409).json({ error: "airtime_uses_automatic_fixed_zero_approval" });
      return res.status(200).json({ id: id.data, status: "approved" });
    } catch {
      return res.status(503).json({ error: "pricing_approval_failed" });
    }
  });

  // One-shot, super-admin initiated catalogue sync. The service secret remains server-side.
  router.post("/admin/airtime-data-pricing/sme-data-proposals/sync", requireAnyRole("super_admin"), async (_req, res) => {
    if (smeDataSyncCompleted) return res.status(409).json({ error: "sme_data_catalogue_sync_already_completed" });
    if (smeDataSyncInFlight) return res.status(409).json({ error: "sme_data_catalogue_sync_in_progress" });
    if (!syncSecret || syncSecret.length < 32) return res.status(503).json({ error: "pricing_sync_service_not_configured" });
    const base = process.env.ARFTECH_PLATFORM_API_BASE_URL;
    if (!base) return res.status(503).json({ error: "platform_api_not_configured" });
    let target: URL;
    try {
      target = new URL("/api/internal/sme-data/pricing-proposals/sync", base);
      if (target.protocol !== "https:" || target.hostname !== "api.arftech.com.ng"
          || target.pathname !== "/api/internal/sme-data/pricing-proposals/sync"
          || target.search || target.hash) {
        return res.status(503).json({ error: "platform_sync_destination_not_allowed" });
      }
    } catch {
      return res.status(503).json({ error: "platform_sync_destination_invalid" });
    }
    smeDataSyncInFlight = true;
    try {
      const response = await platformFetch(target.toString(), {
        method: "POST",
        headers: { "Accept": "application/json", "x-arftech-pricing-key": syncSecret },
        signal: AbortSignal.timeout(25000),
        redirect: "error",
      });
      const body = await response.json().catch(() => ({})) as Record<string, unknown>;
      res.setHeader("Cache-Control", "no-store");
      if (!response.ok) return res.status(response.status >= 500 ? 503 : response.status).json({
        error: typeof body.error === "string" ? body.error : "sme_data_catalogue_sync_failed",
      });
      const summary = {
        received: Number(body.received ?? 0),
        proposals_created: Number(body.proposals_created ?? 0),
        unchanged: Number(body.unchanged ?? 0),
      };
      if (![summary.received, summary.proposals_created, summary.unchanged].every(Number.isSafeInteger)
          || summary.received < 0 || summary.proposals_created < 0 || summary.unchanged < 0
          || summary.proposals_created + summary.unchanged !== summary.received) {
        return res.status(502).json({ error: "sme_data_catalogue_sync_response_invalid" });
      }
      smeDataSyncCompleted = true;
      return res.status(200).json({ status: "completed", ...summary });
    } catch {
      // Never automatically retry: a timeout may occur after the platform has accepted the sync.
      return res.status(503).json({ error: "sme_data_catalogue_sync_outcome_unknown", retryAllowed: false });
    } finally {
      smeDataSyncInFlight = false;
    }
  });

  return router;
}

export function createInternalAirtimeDataPricingRouter(db?: PricingQuery, syncSecret?: string) {
  const router = Router();
  // Trusted platform-to-Command-Centre sync. Supplier costs stay private and every new price starts pending.
  router.post("/sme-data-proposals", async (req, res) => {
    if (!syncSecret || syncSecret.length < 32 || !secretMatches(syncSecret, req.header("x-arftech-pricing-key"))) {
      return res.status(401).json({ error: "invalid_service_pricing_credentials" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    const schema = z.object({
      plans: z.array(z.object({
        network: z.enum(["mtn", "airtel", "glo", "9mobile"]),
        planId: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/),
        providerCostKobo: z.number().int().positive().max(100_000_000),
      }).strict()).min(1).max(100),
    }).strict().refine(value => new Set(value.plans.map(plan => plan.network + ":" + plan.planId.toLowerCase())).size === value.plans.length);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_sme_data_proposal_batch" });
    try {
      const result = await db.transaction(async tx => {
        const outcomes: Array<{ itemKey: string; status: "pending" | "unchanged" }> = [];
        for (const plan of parsed.data.plans) {
          const itemKey = ("sme-data:" + plan.network + ":" + plan.planId).toLowerCase();
          await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [itemKey]);
          const overrides = await tx.query<{ markup_basis_points: number | string }>(
            `SELECT markup_basis_points FROM airtime_data_markup_overrides
             WHERE category = 'sme_data' AND (
               (scope_type = 'item' AND scope_key = $1) OR
               (scope_type = 'network' AND scope_key = $2)
             )
             ORDER BY CASE scope_type WHEN 'item' THEN 1 WHEN 'network' THEN 2 ELSE 3 END LIMIT 1`,
            [itemKey, plan.network],
          );
          const configured = overrides.rows[0] ? overrides : await tx.query<{ markup_basis_points: number | string }>(
            "SELECT markup_basis_points FROM airtime_data_markup_settings WHERE category = 'sme_data'",
          );
          const setting = configured.rows[0];
          if (!setting) throw new Error("sme_data_markup_not_configured");
          const basisPoints = Number(setting.markup_basis_points);
          if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 100000) throw new Error("invalid_sme_data_markup");
          const customerPriceKobo = plan.providerCostKobo + Math.floor((plan.providerCostKobo * basisPoints + 5000) / 10000);
          if (!Number.isSafeInteger(customerPriceKobo) || customerPriceKobo > 100_000_000) throw new Error("sme_data_customer_price_exceeds_limit");
          const latest = await tx.query<{ status: string; provider_cost_kobo: number | string; customer_price_kobo: number | string }>(
            `SELECT status, provider_cost_kobo, customer_price_kobo FROM airtime_data_price_versions
             WHERE item_key = $1 AND status IN ('pending','approved')
             ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [itemKey],
          );
          const current = latest.rows[0];
          if (current && Number(current.provider_cost_kobo) === plan.providerCostKobo
              && Number(current.customer_price_kobo) === customerPriceKobo) {
            outcomes.push({ itemKey, status: "unchanged" });
            continue;
          }
          if (current?.status === "pending") throw new Error("sme_data_pending_proposal_conflict");
          if (current?.status === "approved") {
            await tx.query(
              "UPDATE airtime_data_price_versions SET status = 'superseded' WHERE item_key = $1 AND status = 'approved'",
              [itemKey],
            );
          }
          await tx.query(
            `INSERT INTO airtime_data_price_versions
              (id, item_key, category, provider_cost_kobo, customer_price_kobo, created_by)
             VALUES ($1::uuid, $2, 'sme_data', $3, $4, 'system:arewa-smart-sme-catalogue-sync')`,
            [randomUUID(), itemKey, plan.providerCostKobo, customerPriceKobo],
          );
          outcomes.push({ itemKey, status: "pending" });
        }
        return outcomes;
      });
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        received: result.length,
        proposals_created: result.filter(item => item.status === "pending").length,
        unchanged: result.filter(item => item.status === "unchanged").length,
        plans: result,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "sme_data_pending_proposal_conflict") {
        return res.status(409).json({ error: "sme_data_pending_proposal_conflict", message: "Resolve the existing pending proposal before syncing a changed supplier cost." });
      }
      if (error instanceof Error && error.message === "sme_data_markup_not_configured") {
        return res.status(409).json({ error: "sme_data_markup_not_configured" });
      }
      return res.status(503).json({ error: "sme_data_proposal_sync_failed" });
    }
  });

  router.get("/", async (req, res) => {
    if (!syncSecret || syncSecret.length < 32 || !secretMatches(syncSecret, req.header("x-arftech-pricing-key"))) {
      return res.status(401).json({ error: "invalid_service_pricing_credentials" });
    }
    if (!db) return res.status(503).json({ error: "pricing_data_source_not_configured" });
    try {
      const [pricesResult, policyResult, dataPolicyResult, servicesResult, generalPricesResult, generalReadinessResult] = await Promise.all([
        db.query<{
          item_key: string; currency: string; customer_price_kobo: number | string;
          version: number | string; approved_at: Date | string;
        }>(
          `SELECT DISTINCT ON (item_key)
             item_key, currency, customer_price_kobo, version, approved_at
           FROM airtime_data_price_versions
           WHERE status = 'approved' AND category <> 'airtime'
           ORDER BY item_key, version DESC`,
        ),
        db.query<{
          markup_basis_points: number | string; updated_at: Date | string; policy_version: number | string;
        }>(
          `SELECT s.markup_basis_points, s.updated_at,
                  GREATEST(COALESCE(MAX(h.id), 1), 1)::bigint AS policy_version
           FROM airtime_data_markup_settings s
           LEFT JOIN airtime_data_markup_setting_history h ON h.category = s.category
           WHERE s.category = 'airtime'
           GROUP BY s.markup_basis_points, s.updated_at`,
        ),
        db.query<{
          markup_percent: number | string; approved_at: Date | string | null;
          status: string; policy_version: number | string | null;
        }>(
          `SELECT markup_percent, approved_at, status,
                  CASE WHEN approved_at IS NULL THEN NULL
                    ELSE FLOOR(EXTRACT(EPOCH FROM approved_at))::bigint END AS policy_version
           FROM digital_service_categories
           WHERE category_code = 'DATA'`,
        ),
        db.query<{
          service_code: string; provider_code: string | null;
          provider_readiness_status: string; service_status: string;
          category_status: string; category_approved_at: Date | string | null;
        }>(
          `SELECT s.service_code, s.provider_code,
                  s.provider_readiness_status, s.status AS service_status,
                  c.status AS category_status, c.approved_at AS category_approved_at
           FROM digital_service_catalog s
           INNER JOIN digital_service_categories c ON c.category_code = s.category_code
           WHERE s.service_code IN (
             'MTN_AIRTIME','AIRTEL_AIRTIME','GLO_AIRTIME','NINE_MOBILE_AIRTIME',
             'MTN_DATA','AIRTEL_DATA','GLO_DATA','NINE_MOBILE_DATA'
           )`,
        ),
        db.query<{
          service_code: string; display_name: string; category_code: string; category_name: string;
          currency: string; customer_price_kobo: number | string;
          version: number | string; approved_at: Date | string;
        }>(
          `SELECT DISTINCT ON (p.service_code) p.service_code, s.display_name,
                  c.category_code, c.display_name AS category_name, p.currency,
                  CASE
                    WHEN p.pricing_mode = 'fixed_override' THEN p.customer_price_kobo
                    WHEN p.pricing_mode = 'category_markup' THEN
                      ROUND(p.provider_cost_kobo * (1 + p.markup_percent_snapshot / 100.0))::bigint
                  END AS customer_price_kobo,
                  p.version, p.approved_at
           FROM digital_service_price_versions p
           INNER JOIN digital_service_catalog s ON s.service_code = p.service_code
           INNER JOIN digital_service_categories c ON c.category_code = s.category_code
           WHERE p.status = 'approved'
             AND (p.pricing_mode = 'fixed_override'
               OR (p.pricing_mode = 'category_markup' AND p.markup_percent_snapshot IS NOT NULL))
           ORDER BY p.service_code, p.version DESC`,
        ),
        db.query<{
          service_code: string; provider_code: string | null; provider_readiness_status: string;
          service_status: string; category_status: string; category_approved_at: Date | string | null;
        }>(
          `SELECT s.service_code, s.provider_code, s.provider_readiness_status,
                  s.status AS service_status, c.status AS category_status,
                  c.approved_at AS category_approved_at
           FROM digital_service_catalog s
           INNER JOIN digital_service_categories c ON c.category_code = s.category_code`,
        ),
      ]);
      const policy = policyResult.rows[0];
      const dataPolicy = dataPolicyResult.rows[0];
      const networkByServiceCode: Record<string, string> = {
        AIRTEL_AIRTIME: "100",
        MTN_AIRTIME: "101",
        GLO_AIRTIME: "102",
        NINE_MOBILE_AIRTIME: "103",
      };
      const dataNetworkByServiceCode: Record<string, string> = {
        AIRTEL_DATA: "airtel-data",
        MTN_DATA: "mtn-data",
        GLO_DATA: "glo-data",
        NINE_MOBILE_DATA: "etisalat-data",
      };
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({
        prices: [
          ...pricesResult.rows.map(row => ({
            item_key: row.item_key,
            currency: row.currency,
            customer_price_kobo: Number(row.customer_price_kobo),
            version: Number(row.version),
            approved_at: new Date(row.approved_at).toISOString(),
          })),
          ...generalPricesResult.rows.map(row => ({
            item_key: `service:${row.service_code}`,
            service_code: row.service_code,
            display_name: row.display_name,
            category_code: row.category_code,
            category_name: row.category_name,
            currency: row.currency,
            customer_price_kobo: Number(row.customer_price_kobo),
            version: Number(row.version),
            approved_at: new Date(row.approved_at).toISOString(),
          })),
        ],
        digital_service_readiness: generalReadinessResult.rows.map(row => ({
          service_code: row.service_code,
          provider_configured: Boolean(row.provider_code),
          provider_readiness_status: row.provider_readiness_status,
          service_status: row.service_status,
          category_approved: row.category_status === "approved" && row.category_approved_at !== null,
        })),
        data_markup_policy: {
          enabled: dataPolicy !== undefined && dataPolicy.status === "approved"
            && dataPolicy.approved_at !== null
            && Number.isSafeInteger(Math.round(Number(dataPolicy.markup_percent) * 100))
            && Math.round(Number(dataPolicy.markup_percent) * 100) >= 0
            && Math.round(Number(dataPolicy.markup_percent) * 100) <= 100000
            && Number.isSafeInteger(Number(dataPolicy.policy_version))
            && Number(dataPolicy.policy_version) > 0,
          markup_basis_points: dataPolicy === undefined ? null : Math.round(Number(dataPolicy.markup_percent) * 100),
          policy_version: dataPolicy === undefined ? null : Number(dataPolicy.policy_version),
          approved_at: dataPolicy?.approved_at == null ? null : new Date(dataPolicy.approved_at).toISOString(),
          networks: servicesResult.rows.filter(row => row.service_code in dataNetworkByServiceCode).map(row => ({
            network_code: dataNetworkByServiceCode[row.service_code] || null,
            provider_configured: Boolean(row.provider_code),
            provider_readiness_status: row.provider_readiness_status,
            service_status: row.service_status,
            category_approved: row.category_status === "approved" && row.category_approved_at !== null,
          })),
        },
        airtime_fixed_zero_policy: {
          enabled: policy !== undefined && Number(policy.markup_basis_points) === 0,
          markup_basis_points: policy === undefined ? null : Number(policy.markup_basis_points),
          min_amount: 100,
          max_amount: 5000,
          policy_version: policy === undefined ? null : Number(policy.policy_version),
          approved_at: policy === undefined ? null : new Date(policy.updated_at).toISOString(),
          networks: servicesResult.rows.filter(row => row.service_code in networkByServiceCode).map(row => ({
            network_code: networkByServiceCode[row.service_code],
            provider_configured: Boolean(row.provider_code),
            provider_readiness_status: row.provider_readiness_status,
            service_status: row.service_status,
            category_approved: row.category_status === "approved" && row.category_approved_at !== null,
          })),
        },
      });
    } catch {
      return res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });
  return router;
}
