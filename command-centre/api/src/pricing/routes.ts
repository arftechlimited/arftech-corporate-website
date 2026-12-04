import { randomUUID, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";
import type { ApprovalTransaction } from "../approvals/postgres-approval-repository.js";

interface PricingDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: ApprovalTransaction) => Promise<T>): Promise<T>;
}
const adminRoles = ["super_admin", "executive"] as const;
const ItemType = z.enum(["service", "product"]);
const RuleInput = z.object({
  name: z.string().trim().min(2).max(180),
  providerCostMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  markupType: z.enum(["fixed", "percentage", "manual"]),
  markupValue: z.number().finite().min(0).max(100000000),
  sellingPriceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  isActive: z.boolean().default(true),
});
const DefaultInput = z.object({
  itemType: z.enum(["service", "product"]),
  markupType: z.enum(["fixed", "percentage"]),
  markupValue: z.number().finite().min(0).max(100000000),
});

export function calculateSellingPrice(cost: number, mode: "fixed" | "percentage" | "manual", value: number, manual?: number): number {
  if (mode === "manual") {
    if (!Number.isSafeInteger(manual)) throw new Error("manual_selling_price_required");
    return manual!;
  }
  const amount = mode === "fixed" ? value : Math.round(cost * value / 10000);
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(cost + amount)) throw new Error("price_out_of_range");
  return cost + amount;
}

export function toPrivateServicePrice(row: Record<string, unknown>) {
  const itemKey = String(row.item_key ?? "");
  const sellingPriceMinor = Number(row.selling_price_minor);
  const currency = String(row.currency ?? "");
  if (!itemKey || !Number.isSafeInteger(sellingPriceMinor) || sellingPriceMinor <= 0 || currency !== "NGN") return null;
  return { itemKey, sellingPriceMinor, currency, updatedAt: row.updated_at };
}

export function createPricingRouter(db?: PricingDatabase): Router {
  const router = Router();
  // Private machine-to-machine projection. The shared token is configured only
  // in the two Render services; no supplier cost or markup field is returned.
  router.get("/internal/pricing/services", async (req, res) => {
    const configuredToken = process.env.PRICING_SYNC_TOKEN || "";
    const configuredOrganisation = process.env.PRICING_SYNC_ORGANISATION_ID || "";
    const supplied = req.header("authorization")?.match(/^Bearer ([^\\s]+)$/i)?.[1] || "";
    const expectedBytes = Buffer.from(configuredToken);
    const suppliedBytes = Buffer.from(supplied);
    const tokenValid = expectedBytes.length >= 32 &&
      suppliedBytes.length === expectedBytes.length &&
      timingSafeEqual(suppliedBytes, expectedBytes);
    if (!tokenValid) { res.status(401).json({ error: "unauthorized" }); return; }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(configuredOrganisation)) {
      res.status(503).json({ error: "pricing_sync_not_configured" }); return;
    }
    try {
      const result = await db?.query(
        "SELECT item_key, selling_price_minor, currency, updated_at FROM commercial_pricing WHERE organisation_id=$1::uuid AND item_type='service' AND is_active=true ORDER BY item_key",
        [configuredOrganisation],
      );
      if (!db) { res.status(503).json({ error: "pricing_not_configured" }); return; }
      const prices = (result?.rows || [])
        .map((row: Record<string, unknown>) => toPrivateServicePrice(row))
        .filter((row): row is NonNullable<typeof row> => row !== null);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ prices });
    } catch {
      res.status(503).json({ error: "pricing_sync_temporarily_unavailable" });
    }
  });
  router.get("/admin/pricing", requireAnyRole(...adminRoles), async (req, res) => {
    const principal = req.principal!;
    if (!db || !principal.organisationId) { res.status(503).json({ error: "pricing_not_configured" }); return; }
    try {
      const [items, defaults] = await Promise.all([
        db.query("SELECT id,item_type,item_key,item_name,provider_cost_minor,markup_type,markup_value,selling_price_minor,currency,is_active,updated_at FROM commercial_pricing WHERE organisation_id=$1::uuid ORDER BY item_type,item_name", [principal.organisationId]),
        db.query("SELECT item_type,markup_type,markup_value,updated_at FROM commercial_pricing_defaults WHERE organisation_id=$1::uuid ORDER BY item_type", [principal.organisationId]),
      ]);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ pricing: items.rows, defaults: defaults.rows });
    } catch {
      res.status(503).json({ error: "pricing_temporarily_unavailable" });
    }
  });

  router.put("/admin/pricing/:itemType/:itemKey", requireAnyRole(...adminRoles), async (req, res) => {
    const principal = req.principal!;
    if (!db || !principal.organisationId) { res.status(503).json({ error: "pricing_not_configured" }); return; }
    const type = ItemType.safeParse(req.params.itemType);
    const key = z.string().trim().min(1).max(180).safeParse(req.params.itemKey);
    const parsed = RuleInput.safeParse(req.body);
    if (!type.success || !key.success || !parsed.success) { res.status(400).json({ error: "invalid_pricing_input" }); return; }
    let sellingPrice: number;
    try {
      sellingPrice = calculateSellingPrice(parsed.data.providerCostMinor, parsed.data.markupType, parsed.data.markupValue, parsed.data.sellingPriceMinor);
      if (sellingPrice < parsed.data.providerCostMinor) { res.status(400).json({ error: "selling_price_below_provider_cost" }); return; }
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "invalid_pricing_input" }); return;
    }
    try {
      const saved = await db.transaction(async tx => {
        const actor = await tx.query<{ id: string }>(
          "SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' LIMIT 1 FOR SHARE OF u,m",
          [principal.organisationId, principal.subject]);
        const actorId = actor.rows[0]?.id;
        if (!actorId) throw new Error("active_membership_required");
        const result = await tx.query(
          `INSERT INTO commercial_pricing (id,organisation_id,item_type,item_key,item_name,provider_cost_minor,markup_type,markup_value,selling_price_minor,is_active,updated_by_user_id)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11::uuid)
           ON CONFLICT (organisation_id,item_type,item_key) DO UPDATE SET item_name=EXCLUDED.item_name,provider_cost_minor=EXCLUDED.provider_cost_minor,markup_type=EXCLUDED.markup_type,markup_value=EXCLUDED.markup_value,selling_price_minor=EXCLUDED.selling_price_minor,is_active=EXCLUDED.is_active,updated_by_user_id=EXCLUDED.updated_by_user_id,updated_at=now()
           RETURNING id,item_type,item_key,item_name,provider_cost_minor,markup_type,markup_value,selling_price_minor,currency,is_active,updated_at`,
          [randomUUID(),principal.organisationId,type.data,key.data,parsed.data.name,parsed.data.providerCostMinor,parsed.data.markupType,parsed.data.markupValue,sellingPrice,parsed.data.isActive,actorId]);
        await tx.query(
          "INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata) VALUES ($1::uuid,$2::uuid,$3::uuid,'pricing.rule_updated','commercial_pricing',$4,'success',$5,$6::jsonb)",
          [randomUUID(),principal.organisationId,actorId,result.rows[0]?.id,randomUUID(),JSON.stringify({itemType:type.data,itemKey:key.data,markupType:parsed.data.markupType})]);
        return result.rows[0];
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ pricing: saved });
    } catch (error) {
      if (error instanceof Error && error.message === "active_membership_required") { res.status(403).json({ error: "active_membership_required" }); return; }
      res.status(503).json({ error: "pricing_save_temporarily_unavailable" });
    }
  });

  router.put("/admin/pricing-defaults", requireAnyRole(...adminRoles), async (req, res) => {
    const principal = req.principal!;
    if (!db || !principal.organisationId) { res.status(503).json({ error: "pricing_not_configured" }); return; }
    const parsed = DefaultInput.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_pricing_default" }); return; }
    try {
      const saved = await db.transaction(async tx => {
        const actor = await tx.query<{ id: string }>(
          "SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' LIMIT 1 FOR SHARE OF u,m",
          [principal.organisationId,principal.subject]);
        const actorId = actor.rows[0]?.id;
        if (!actorId) throw new Error("active_membership_required");
        const result = await tx.query(
          `INSERT INTO commercial_pricing_defaults (id,organisation_id,item_type,markup_type,markup_value,updated_by_user_id)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6::uuid)
           ON CONFLICT (organisation_id,item_type) DO UPDATE SET markup_type=EXCLUDED.markup_type,markup_value=EXCLUDED.markup_value,updated_by_user_id=EXCLUDED.updated_by_user_id,updated_at=now()
           RETURNING item_type,markup_type,markup_value,updated_at`,
          [randomUUID(),principal.organisationId,parsed.data.itemType,parsed.data.markupType,parsed.data.markupValue,actorId]);
        await tx.query(
          "INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata) VALUES ($1::uuid,$2::uuid,$3::uuid,'pricing.default_updated','commercial_pricing_default',$4,'success',$5,$6::jsonb)",
          [randomUUID(),principal.organisationId,actorId,parsed.data.itemType,randomUUID(),JSON.stringify({itemType:parsed.data.itemType,markupType:parsed.data.markupType})]);
        return result.rows[0];
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ default: saved });
    } catch (error) {
      if (error instanceof Error && error.message === "active_membership_required") { res.status(403).json({ error: "active_membership_required" }); return; }
      res.status(503).json({ error: "pricing_default_save_temporarily_unavailable" });
    }
  });
  return router;
}
