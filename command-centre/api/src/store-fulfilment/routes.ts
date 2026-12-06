import { timingSafeEqual } from "node:crypto";
import express from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

const StaffRoles = ["super_admin", "executive", "division_lead", "staff"] as const;
const RateManagerRoles = ["super_admin", "executive"] as const;
interface DeliveryRateDatabase { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }
const UuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const QuoteInputSchema = z.object({
  checkoutType: z.enum(["guest", "customer"]),
  amountNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  provider: z.string().trim().min(1).max(80),
  service: z.string().trim().min(1).max(100),
  eta: z.string().trim().max(120).optional().default(""),
  etaEvidence: z.string().trim().max(300).optional().default(""),
  reference: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
  validForMinutes: z.number().int().min(1).max(30).optional().default(30),
}).strict();

export function nairaToKobo(value: string): number {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) throw new Error("invalid_delivery_amount");
  const [whole, fraction = ""] = value.split(".");
  const kobo = BigInt(whole ?? '0') * 100n + BigInt((fraction + "00").slice(0, 2));
  if (kobo < 1n || kobo > 100_000_000n) throw new Error("invalid_delivery_amount");
  return Number(kobo);
}

function platformBaseUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/$/, "");
  } catch { return null; }
}

const DeliveryRateInputSchema = z.object({
  dispatchState: z.string().trim().min(2).max(80),
  destinationState: z.string().trim().min(2).max(80),
  amountNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  etaLabel: z.string().trim().max(120).optional().default(""),
  etaEvidence: z.string().trim().max(300).optional().default(""),
}).strict().refine(value => Boolean(value.etaLabel) === Boolean(value.etaEvidence) && (!value.etaEvidence || value.etaEvidence.length >= 8), {
  message: "ETA requires supporting evidence",
});

export function createStoreFulfilmentRouter(options: {
  platformApiBaseUrl?: string;
  operationsSecret?: string;
  fetcher?: typeof fetch;
  database?: DeliveryRateDatabase;
} = {}) {
  const router = express.Router();
  const baseUrl = platformBaseUrl(options.platformApiBaseUrl);
  const secret = options.operationsSecret?.trim() || "";
  const fetcher = options.fetcher || fetch;
  const database = options.database;

  router.get("/store-fulfilment/delivery-rates", requireAnyRole(...RateManagerRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "delivery_rate_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id, dispatch_state, destination_state, amount_kobo, eta_label,
                eta_verified, is_active, updated_at
         FROM public.store_delivery_state_rates
         WHERE service_level = 'normal'
         ORDER BY dispatch_state, destination_state`,
      );
      return res.status(200).json({ rates: result.rows });
    } catch {
      return res.status(503).json({ error: "delivery_rates_unavailable" });
    }
  });

  router.post("/store-fulfilment/delivery-rates", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed = DeliveryRateInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_normal_delivery_rate" });
    if (!database) return res.status(503).json({ error: "delivery_rate_database_unavailable" });
    let amountKobo: number;
    try { amountKobo = nairaToKobo(parsed.data.amountNaira); }
    catch { return res.status(400).json({ error: "invalid_delivery_amount" }); }
    const dispatchState = parsed.data.dispatchState.trim().replace(/\s+/g, " ").toUpperCase();
    const destinationState = parsed.data.destinationState.trim().replace(/\s+/g, " ").toUpperCase();
    try {
      const result = await database.query(
        `INSERT INTO public.store_delivery_state_rates
          (dispatch_state, destination_state, service_level, amount_kobo,
           eta_label, eta_evidence, eta_verified, is_active, updated_at)
         VALUES ($1, $2, 'normal', $3, $4, $5, $6, true, now())
         ON CONFLICT (dispatch_state, destination_state, service_level)
         DO UPDATE SET amount_kobo = EXCLUDED.amount_kobo,
           eta_label = EXCLUDED.eta_label, eta_evidence = EXCLUDED.eta_evidence,
           eta_verified = EXCLUDED.eta_verified, is_active = true, updated_at = now()
         RETURNING id, dispatch_state, destination_state, amount_kobo,
                   eta_label, eta_verified, is_active, updated_at`,
        [dispatchState, destinationState, amountKobo, parsed.data.etaLabel || null,
          parsed.data.etaEvidence || null, Boolean(parsed.data.etaLabel && parsed.data.etaEvidence)],
      );
      return res.status(200).json({ rate: result.rows[0] });
    } catch {
      return res.status(503).json({ error: "delivery_rate_save_failed" });
    }
  });

  router.get("/internal/store/delivery-rates", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const supplied = req.header("x-arftech-store-operations-secret") || "";
    const a = Buffer.from(secret);
    const b = Buffer.from(supplied);
    if (a.length < 32 || a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(401).json({ error: "invalid_store_operations_credentials" });
    }
    if (!database) return res.status(503).json({ error: "delivery_rate_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT dispatch_state, destination_state, amount_kobo, eta_label,
                eta_evidence, eta_verified, updated_at
         FROM public.store_delivery_state_rates
         WHERE service_level = 'normal' AND is_active = true
         ORDER BY dispatch_state, destination_state`,
      );
      return res.status(200).json({ rates: result.rows });
    } catch {
      return res.status(503).json({ error: "delivery_rates_unavailable" });
    }
  });

  router.get("/store-fulfilment/orders", requireAnyRole(...StaffRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!baseUrl || secret.length < 32) {
      res.status(503).json({ error: "store_fulfilment_service_not_configured" });
      return;
    }
    try {
      const response = await fetcher(baseUrl + "/api/internal/store/delivery-queue", {
        method: "GET",
        headers: { accept: "application/json", "x-arftech-store-operations-secret": secret },
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json().catch(() => ({})) as { orders?: unknown[]; error?: string };
      if (!response.ok || !Array.isArray(data.orders)) {
        res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
          .json({ error: data.error || "store_delivery_queue_unavailable" });
        return;
      }
      res.status(200).json({ orders: data.orders, checkedAt: new Date().toISOString() });
    } catch {
      res.status(502).json({ error: "store_delivery_queue_unavailable" });
    }
  });

  router.post("/store-fulfilment/orders/:orderId/delivery-quote", requireAnyRole(...StaffRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const orderId = UuidSchema.safeParse(req.params.orderId);
    const parsed = QuoteInputSchema.safeParse(req.body);
    if (!orderId.success || !parsed.success) {
      res.status(400).json({ error: "invalid_store_delivery_quote" });
      return;
    }
    const input = parsed.data;
    const hasEta = Boolean(input.eta);
    const hasEvidence = Boolean(input.etaEvidence);
    if (hasEta !== hasEvidence || (hasEvidence && input.etaEvidence.length < 8)) {
      res.status(400).json({ error: "delivery_eta_requires_evidence" });
      return;
    }
    if (!baseUrl || secret.length < 32) {
      res.status(503).json({ error: "store_fulfilment_service_not_configured" });
      return;
    }
    let amountKobo: number;
    try { amountKobo = nairaToKobo(input.amountNaira); }
    catch { res.status(400).json({ error: "invalid_delivery_amount" }); return; }

    const target = input.checkoutType === "guest"
      ? "/api/internal/store/orders/" + orderId.data + "/delivery-quote"
      : "/api/internal/store/customer-orders/" + orderId.data + "/delivery-quote";
    try {
      const response = await fetcher(baseUrl + target, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "x-arftech-store-operations-secret": secret,
          "x-arftech-store-operator": String(req.principal?.subject || "command-centre-staff").slice(0, 200),
        },
        body: JSON.stringify({
          amountKobo, provider: input.provider, service: input.service,
          eta: hasEta ? input.eta : null, etaVerified: hasEta,
          etaEvidence: hasEvidence ? input.etaEvidence : null,
          reference: input.reference || null, notes: input.notes || null,
          validForMinutes: input.validForMinutes,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
          .json({ error: typeof data?.error === "string" ? data.error : "delivery_quote_submission_failed" });
        return;
      }
      res.status(200).json(data);
    } catch {
      res.status(502).json({ error: "delivery_quote_submission_failed" });
    }
  });

  return router;
}
