import { Router } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

const DeliveryQuoteSchema = z.object({
  amountKobo: z.number().int().min(1).max(100000000),
  provider: z.string().trim().min(1).max(80),
  service: z.string().trim().min(1).max(100),
  eta: z.string().trim().max(120).optional(),
  etaVerified: z.boolean().optional().default(false),
  etaEvidence: z.string().trim().min(8).max(300).optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  validForMinutes: z.number().int().min(1).max(30).optional(),
}).strict().refine(v => !v.etaVerified || Boolean(v.eta?.trim() && v.etaEvidence?.trim()), { message: "Verified delivery estimates require evidence." });

function getPlatformConfig(apiBaseUrl?: string, secret?: string) {
  if (!apiBaseUrl || !secret || secret.length < 32) return null;
  try {
    const url = new URL(apiBaseUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return { base: url.toString().replace(/\/$/, ""), secret };
  } catch {
    return null;
  }
}

export function createStoreOperationsRouter(config: { apiBaseUrl?: string; secret?: string }) {
  const router = Router();
  const roles = ["super_admin", "executive", "division_lead", "project_manager", "staff"] as const;
  const platform = () => getPlatformConfig(config.apiBaseUrl, config.secret);

  router.get("/store/orders", requireAnyRole(...roles), async (req, res) => {
    const target = platform();
    if (!target) return res.status(503).json({ error: "store_operations_not_configured" });
    try {
      const response = await fetch(target.base + "/api/internal/store/orders", {
        headers: {
          "x-arftech-store-operations-secret": target.secret,
          "accept": "application/json",
        },
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({ error: "invalid_platform_response" }));
      res.setHeader("Cache-Control", "no-store");
      return res.status(response.status).json(data);
    } catch {
      return res.status(503).json({ error: "store_orders_temporarily_unavailable" });
    }
  });

  router.post("/store/orders/:orderId/reconcile-stock", requireAnyRole("super_admin", "executive"), async (req, res) => {
    const target = platform();
    if (!target) return res.status(503).json({ error: "store_operations_not_configured" });
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: "invalid_order_id" });
    try {
      const response = await fetch(target.base + "/api/internal/store/orders/" + orderId.data + "/reconcile-stock", {
        method: "POST",
        headers: {
          "x-arftech-store-operations-secret": target.secret,
          "content-type": "application/json",
          "accept": "application/json",
        },
        body: JSON.stringify({ orderId: orderId.data }),
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({ error: "invalid_platform_response" }));
      res.setHeader("Cache-Control", "no-store");
      return res.status(response.status).json(data);
    } catch {
      return res.status(503).json({ error: "store_stock_reconciliation_unavailable" });
    }
  });

  router.post("/store/orders/:orderId/delivery-quote", requireAnyRole(...roles), async (req, res) => {
    const target = platform();
    if (!target) return res.status(503).json({ error: "store_operations_not_configured" });
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    const quote = DeliveryQuoteSchema.safeParse(req.body);
    if (!orderId.success) return res.status(400).json({ error: "invalid_order_id" });
    if (!quote.success) return res.status(400).json({ error: "invalid_delivery_quote" });
    try {
      const response = await fetch(target.base + "/api/internal/store/orders/" + orderId.data + "/delivery-quote", {
        method: "POST",
        headers: {
          "x-arftech-store-operations-secret": target.secret,
          "x-arftech-store-operations-actor": req.principal!.subject,
          "x-arftech-store-operations-role": req.principal!.roles.join(","),
          "content-type": "application/json",
          "accept": "application/json",
        },
        body: JSON.stringify(quote.data),
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({ error: "invalid_platform_response" }));
      res.setHeader("Cache-Control", "no-store");
      return res.status(response.status).json(data);
    } catch {
      return res.status(503).json({ error: "delivery_quote_submission_unavailable" });
    }
  });

  return router;
}
