import { createHash, timingSafeEqual } from "node:crypto";
import express from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";
import { createCatalogueInventoryBatchRouter } from "../catalogue/inventory-batches.js";

const StaffRoles = ["super_admin", "executive", "division_lead", "staff"] as const;
const RateManagerRoles = ["super_admin", "executive"] as const;
interface DeliveryRateTransaction { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }
interface DeliveryRateDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction?<T>(work: (tx: DeliveryRateTransaction) => Promise<T>): Promise<T>;
}
const UuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const DispatchAllocationInputSchema = z.object({
  orderItemId: UuidSchema,
  batchId: UuidSchema,
  quantity: z.number().int().min(1).max(100000000),
}).strict();
const DispatchConfirmationInputSchema = z.object({
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,100}$/),
  reason: z.string().trim().min(8).max(500),
  allocations: z.array(DispatchAllocationInputSchema).min(1).max(500),
}).strict().superRefine((value, context) => {
  const seen = new Set<string>();
  for (const allocation of value.allocations) {
    const key = allocation.orderItemId + ":" + allocation.batchId;
    if (seen.has(key)) context.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate item and batch allocation" });
    seen.add(key);
  }
});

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
}).strict().refine(value => {
  const freeQuote = Number(value.amountNaira) === 0;
  const service = value.service.trim().toLowerCase();
  const hasVerifiedEta = Boolean(value.eta && value.etaEvidence && value.etaEvidence.length >= 8);
  if (service === "free shipping") return freeQuote && !value.eta && !value.etaEvidence;
  if (service === "normal delivery" || service === "fast delivery") return !freeQuote && hasVerifiedEta;
  return freeQuote ? !value.eta && !value.etaEvidence : hasVerifiedEta;
}, { message: "Normal and Fast delivery require a paid quote with verified ETA evidence; Free shipping must be ₦0.00 and must not include ETA fields." });

export function nairaToKobo(value: string): number {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) throw new Error("invalid_delivery_amount");
  const [whole, fraction = ""] = value.split(".");
  const kobo = BigInt(whole ?? '0') * 100n + BigInt((fraction + "00").slice(0, 2));
  if (kobo < 1n || kobo > 100_000_000n) throw new Error("invalid_delivery_amount");
  return Number(kobo);
}

function quoteNairaToKobo(value: string): number {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) throw new Error("invalid_delivery_amount");
  const [whole, fraction = ""] = value.split(".");
  const kobo = BigInt(whole ?? '0') * 100n + BigInt((fraction + "00").slice(0, 2));
  if (kobo < 0n || kobo > 100_000_000n) throw new Error("invalid_delivery_amount");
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

const NationalProfileInputSchema = z.object({
  localFeeNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  neighbouringFeeNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  otherFeeNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  farDistanceFeeNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  reason: z.string().trim().min(8).max(500),
}).strict();
const NationalClassificationInputSchema = z.object({
  assignments: z.array(z.object({
    destinationState: z.string().trim().min(2).max(100),
    category: z.enum(["local","neighbouring","other","far_distance","unconfigured"]),
  }).strict()).min(1).max(37),
  reason: z.string().trim().min(8).max(500),
}).strict();
const DeliveryRateStatusInputSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(8).max(500),
}).strict();
const InternalDeliveryQuoteInputSchema = z.object({
  dispatchState: z.string().trim().min(2).max(100),
  destinationState: z.string().trim().min(2).max(100),
  destinationLga: z.string().trim().max(100).optional().default(""),
}).strict();

function canonicalDeliveryState(value: string): string {
  const state=value.trim().replace(/\s+/g," ").toUpperCase();
  if(["FCT","FEDERAL CAPITAL TERRITORY","ABUJA"].includes(state)) return "FCT";
  return state;
}

const DeliveryRateInputSchema = z.object({
  dispatchState: z.string().trim().min(2).max(80),
  destinationState: z.string().trim().min(2).max(80),
  dispatchLga: z.string().trim().max(100).optional().default(""),
  destinationLga: z.string().trim().max(100).optional().default(""),
  amountNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  etaLabel: z.string().trim().max(120).optional().default(""),
  etaEvidence: z.string().trim().max(300).optional().default(""),
  reason: z.string().trim().min(8).max(500),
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

  router.get("/store-fulfilment/dispatch-queue", requireAnyRole(...StaffRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!baseUrl || secret.length < 32) return res.status(503).json({ error: "dispatch_queue_not_configured" });
    try {
      const response = await fetcher(baseUrl + "/api/internal/store/dispatch-queue", {
        method: "GET",
        headers: { accept: "application/json", "x-arftech-store-operations-secret": secret },
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => ({})) as {
        orders?: Array<Record<string, unknown>>;
        checkedAt?: string;
        readOnly?: boolean;
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.orders)) {
        return res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
          .json({ error: data.error || "dispatch_queue_unavailable" });
      }
      return res.status(200).json({
        orders: data.orders.slice(0, 100),
        checkedAt: data.checkedAt || new Date().toISOString(),
        readOnly: true,
      });
    } catch {
      return res.status(503).json({ error: "dispatch_queue_unavailable" });
    }
  });

  router.post("/store-fulfilment/orders/:orderId/dispatch", requireAnyRole(...StaffRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const orderId = UuidSchema.safeParse(req.params.orderId);
    const parsed = DispatchConfirmationInputSchema.safeParse(req.body);
    if (!orderId.success || !parsed.success) return res.status(400).json({ error: "invalid_store_dispatch_confirmation" });
    if (!baseUrl || secret.length < 32) return res.status(503).json({ error: "dispatch_confirmation_not_configured" });
    if (!database?.transaction) return res.status(503).json({ error: "dispatch_database_transactions_unavailable" });

    const actor = String(req.principal?.subject || "command-centre").slice(0, 200);
    const allocations = [...parsed.data.allocations].sort((a,b) =>
      a.orderItemId.localeCompare(b.orderItemId) || a.batchId.localeCompare(b.batchId));
    const fingerprint = createHash("sha256").update(JSON.stringify(allocations)).digest("hex");
    type BatchRow = {
      id: string; product_id: string; location_id: string; lot_number: string;
      supplier_name: string | null; supplier_reference: string | null;
      manufactured_on: string | Date | null; expires_on: string | Date | null;
      received_quantity: number; status: string; is_expired: boolean;
      product_name: string; state: string | null; city: string | null;
      stock_location: string | null; dispatch_point: string | null;
    };
    type DispatchRow = { id: string; idempotency_key: string; payload_sha256: string; status: string; platform_dispatch_id: string | null };
    type StoredAllocation = {
      order_item_id: string; batch_id: string; product_id: string; location_id: string;
      lot_number: string; manufactured_on: string | Date | null; expires_on: string | Date | null;
      quantity: number; batch_snapshot: Record<string, unknown>;
    };
    const dateOnly = (value: string | Date | null) => value == null ? null
      : value instanceof Date ? value.toISOString().slice(0,10) : String(value).slice(0,10);
    let prepared: { dispatchId: string; idempotencyKey: string; allocations: Array<Record<string, unknown>>; committed: boolean; platformDispatchId: string | null };
    try {
      prepared = await database.transaction(async tx => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [orderId.data]);
        const existing = await tx.query<DispatchRow>(
          `SELECT id,idempotency_key,payload_sha256,status,platform_dispatch_id
           FROM public.catalogue_product_inventory_batch_dispatches
           WHERE order_id=$1::uuid FOR UPDATE`, [orderId.data],
        );
        let retryDispatchId: string | null = null;
        if (existing.rows[0]) {
          const row = existing.rows[0];
          if (row.status === "committed") {
            if (row.idempotency_key !== parsed.data.idempotencyKey || row.payload_sha256.trim() !== fingerprint) {
              throw Object.assign(new Error("store_order_dispatch_conflict"), { statusCode: 409 });
            }
            return {
              dispatchId: row.id, idempotencyKey: row.idempotency_key, allocations: [],
              committed: true, platformDispatchId: row.platform_dispatch_id,
            };
          }
          if (row.status === "pending") {
            if (row.idempotency_key !== parsed.data.idempotencyKey || row.payload_sha256.trim() !== fingerprint) {
              throw Object.assign(new Error("store_order_dispatch_conflict"), { statusCode: 409 });
            }
            const saved = await tx.query<StoredAllocation>(
              `SELECT a.order_item_id,a.batch_id,a.product_id,a.location_id,a.lot_number,
                      a.manufactured_on,a.expires_on,a.quantity,a.batch_snapshot
               FROM public.catalogue_product_inventory_batch_dispatch_allocations a
               WHERE a.dispatch_id=$1::uuid ORDER BY a.order_item_id,a.batch_id`, [row.id],
            );
            if (!saved.rows.length) throw Object.assign(new Error("store_dispatch_pending_allocations_missing"), { statusCode: 409 });
            return {
              dispatchId: row.id, idempotencyKey: row.idempotency_key, committed: false,
              platformDispatchId: row.platform_dispatch_id,
              allocations: saved.rows.map(a => ({
                orderItemId:a.order_item_id,productId:a.product_id,locationId:a.location_id,
                batchId:a.batch_id,lotNumber:a.lot_number,manufacturedOn:dateOnly(a.manufactured_on),
                expiresOn:dateOnly(a.expires_on),quantity:Number(a.quantity),batchSnapshot:a.batch_snapshot || {},
              })),
            };
          }
          if (row.status !== "failed") throw Object.assign(new Error("store_order_dispatch_conflict"), { statusCode: 409 });
          await tx.query(
            `DELETE FROM public.catalogue_product_inventory_batch_dispatch_allocations WHERE dispatch_id=$1::uuid`,
            [row.id],
          );
          await tx.query(
            `UPDATE public.catalogue_product_inventory_batch_dispatches
             SET idempotency_key=$2,payload_sha256=$3,status='pending',dispatched_by=$4,reason=$5,
                 failure_code=NULL,platform_dispatch_id=NULL,updated_at=now()
             WHERE id=$1::uuid AND status='failed'`,
            [row.id,parsed.data.idempotencyKey,fingerprint,actor,parsed.data.reason],
          );
          retryDispatchId = row.id;
        }

        const batchIds = [...new Set(allocations.map(a => a.batchId))].sort();
        const selected = await tx.query<BatchRow>(
          `SELECT b.id,b.product_id,b.location_id,b.lot_number,b.supplier_name,b.supplier_reference,
                  b.manufactured_on,b.expires_on,b.received_quantity,b.status,
                  (b.expires_on IS NOT NULL AND b.expires_on < CURRENT_DATE) AS is_expired,
                  p.name AS product_name,l.state,l.city,l.stock_location,l.dispatch_point
           FROM public.catalogue_product_inventory_batches b
           JOIN public.catalogue_products p ON p.id=b.product_id
           JOIN public.catalogue_product_locations l
             ON l.product_id=b.product_id AND l.id=b.location_id
           WHERE b.id=ANY($1::uuid[])
           ORDER BY b.id FOR UPDATE OF b`, [batchIds],
        );
        if (selected.rows.length !== batchIds.length) throw Object.assign(new Error("inventory_batch_not_found"), { statusCode: 409 });
        const batchMap = new Map(selected.rows.map(row => [row.id,row]));
        const requestedByBatch = new Map<string,number>();
        for (const allocation of allocations) requestedByBatch.set(allocation.batchId,
          (requestedByBatch.get(allocation.batchId) || 0) + allocation.quantity);
        for (const [batchId, requested] of requestedByBatch) {
          const batch = batchMap.get(batchId)!;
          if (batch.status !== "verified" || batch.is_expired) {
            throw Object.assign(new Error("inventory_batch_not_verified_or_expired"), { statusCode: 409 });
          }
          const allocated = await tx.query<{ allocated_quantity: number }>(
            `SELECT COALESCE(SUM(a.quantity),0)::int AS allocated_quantity
             FROM public.catalogue_product_inventory_batch_dispatch_allocations a
             JOIN public.catalogue_product_inventory_batch_dispatches d ON d.id=a.dispatch_id
             WHERE a.batch_id=$1::uuid AND d.status IN ('pending','committed')`, [batchId],
          );
          if (Number(allocated.rows[0]?.allocated_quantity || 0) + requested > Number(batch.received_quantity)) {
            throw Object.assign(new Error("inventory_batch_received_quantity_exceeded"), { statusCode: 409 });
          }
        }

        let dispatchId = retryDispatchId;
        if (!dispatchId) {
          const inserted = await tx.query<{ id: string }>(
            `INSERT INTO public.catalogue_product_inventory_batch_dispatches
              (order_id,idempotency_key,payload_sha256,status,dispatched_by,reason)
             VALUES($1::uuid,$2,$3,'pending',$4,$5) RETURNING id`,
            [orderId.data,parsed.data.idempotencyKey,fingerprint,actor,parsed.data.reason],
          );
          dispatchId = inserted.rows[0]?.id || null;
        }
        if (!dispatchId) throw new Error("store_dispatch_record_create_failed");
        const platformAllocations: Array<Record<string, unknown>> = [];
        for (const allocation of allocations) {
          const batch = batchMap.get(allocation.batchId)!;
          const manufacturedOn = dateOnly(batch.manufactured_on);
          const expiresOn = dateOnly(batch.expires_on);
          const snapshot = {
            product_name: batch.product_name,
            supplier_name: batch.supplier_name,
            supplier_reference: batch.supplier_reference,
            location: { state: batch.state, city: batch.city, stock_location: batch.stock_location, dispatch_point: batch.dispatch_point },
          };
          await tx.query(
            `INSERT INTO public.catalogue_product_inventory_batch_dispatch_allocations
              (dispatch_id,batch_id,order_item_id,product_id,location_id,lot_number,
               manufactured_on,expires_on,quantity,batch_snapshot)
             VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6,$7::date,$8::date,$9,$10::jsonb)`,
            [dispatchId,batch.id,allocation.orderItemId,batch.product_id,batch.location_id,batch.lot_number,
              manufacturedOn,expiresOn,allocation.quantity,JSON.stringify(snapshot)],
          );
          platformAllocations.push({
            orderItemId:allocation.orderItemId,productId:batch.product_id,locationId:batch.location_id,
            batchId:batch.id,lotNumber:batch.lot_number,manufacturedOn,expiresOn,
            quantity:allocation.quantity,batchSnapshot:snapshot,
          });
        }
        return { dispatchId,idempotencyKey:parsed.data.idempotencyKey,allocations:platformAllocations,
          committed:false,platformDispatchId:null };
      });
    } catch (error) {
      const status = Number((error as {statusCode?:number})?.statusCode || 0);
      return res.status(status >= 400 && status < 500 ? status : 503)
        .json({ error: (error as Error)?.message || "store_dispatch_preparation_failed" });
    }
    if (prepared.committed) return res.status(200).json({
      dispatched:true,duplicate:true,dispatchId:prepared.dispatchId,platformDispatchId:prepared.platformDispatchId,
    });

    try {
      const response = await fetcher(baseUrl + "/api/internal/store/orders/" + encodeURIComponent(orderId.data) + "/dispatch-confirmation", {
        method:"POST",
        headers:{
          accept:"application/json","content-type":"application/json",
          "x-arftech-store-operations-secret":secret,
          "x-arftech-store-operations-actor":actor,
        },
        body:JSON.stringify({idempotencyKey:prepared.idempotencyKey,allocations:prepared.allocations}),
        signal:AbortSignal.timeout(20000),
      });
      const data = await response.json().catch(() => ({})) as {
        dispatch?: { id?: string }; duplicate?: boolean; error?: string;
      };
      if (!response.ok || !data.dispatch?.id) {
        const code = data.error || "platform_dispatch_confirmation_unavailable";
        if (response.status >= 400 && response.status < 500 && ![401,403,408,429].includes(response.status)) {
          await database.transaction(async tx => {
            await tx.query(
              `UPDATE public.catalogue_product_inventory_batch_dispatches
               SET status='failed',failure_code=$2,updated_at=now()
               WHERE id=$1::uuid AND status='pending'`, [prepared.dispatchId,code.slice(0,120)],
            );
          });
        }
        return res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
          .json({ error:code, dispatchPending:response.status >= 500 || [401,403,408,429].includes(response.status) });
      }
      const platformDispatchId = data.dispatch.id;
      await database.transaction(async tx => {
        const saved = await tx.query<{ id: string }>(
          `UPDATE public.catalogue_product_inventory_batch_dispatches
           SET status='committed',platform_dispatch_id=$2::uuid,updated_at=now(),committed_at=COALESCE(committed_at,now())
           WHERE id=$1::uuid AND status='pending' RETURNING id`,
          [prepared.dispatchId,platformDispatchId],
        );
        if (saved.rows.length) {
          await tx.query(
            `INSERT INTO public.catalogue_product_inventory_batch_audit
              (batch_id,action,before_value,after_value,reason,actor)
             SELECT a.batch_id,'allocated',NULL,
               jsonb_build_object('dispatch_id',d.id,'order_id',d.order_id,'platform_dispatch_id',$2::uuid,
                 'order_item_id',a.order_item_id,'quantity',a.quantity),
               d.reason,d.dispatched_by
             FROM public.catalogue_product_inventory_batch_dispatch_allocations a
             JOIN public.catalogue_product_inventory_batch_dispatches d ON d.id=a.dispatch_id
             WHERE d.id=$1::uuid`,
            [prepared.dispatchId,platformDispatchId],
          );
        }
      });
      return res.status(data.duplicate ? 200 : 201).json({
        dispatched:true,duplicate:Boolean(data.duplicate),dispatchId:prepared.dispatchId,platformDispatchId,
      });
    } catch {
      // Keep pending allocations reserved. A retry with the same idempotency key
      // safely replays the same Platform request if the first response was lost.
      return res.status(503).json({ error:"store_dispatch_confirmation_pending",dispatchPending:true,
        dispatchId:prepared.dispatchId,idempotencyKey:prepared.idempotencyKey });
    }
  });

  router.get("/store-fulfilment/receipt-status", requireAnyRole(...StaffRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!baseUrl || secret.length < 32) return res.status(503).json({ error: "receipt_status_not_configured" });
    try {
      const response = await fetcher(baseUrl + "/api/internal/store/receipts", {
        method: "GET",
        headers: { accept: "application/json", "x-arftech-store-operations-secret": secret },
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => ({})) as {
        receipts?: Array<{
          id?: string; order_id?: string; order_number?: string; receipt_type?: string;
          recipient_email?: string; status?: string; attempts?: number; last_error_code?: string | null;
          created_at?: string; updated_at?: string; sent_at?: string | null;
        }>;
        checkedAt?: string;
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.receipts)) {
        return res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
          .json({ error: data.error || "receipt_status_unavailable" });
      }
      const receipts = data.receipts.slice(0, 100).map(item => ({
        id: item.id, orderId: item.order_id, orderNumber: item.order_number,
        receiptType: item.receipt_type, recipientEmail: item.recipient_email,
        status: item.status, attempts: item.attempts, lastErrorCode: item.last_error_code || null,
        createdAt: item.created_at, updatedAt: item.updated_at, sentAt: item.sent_at || null,
      }));
      return res.status(200).json({ receipts, checkedAt: data.checkedAt || new Date().toISOString() });
    } catch {
      return res.status(503).json({ error: "receipt_status_unavailable" });
    }
  });

  router.get("/store-fulfilment/national-pricing", requireAnyRole(...RateManagerRoles), async (_req,res) => {
    res.setHeader("Cache-Control","no-store");
    if(!database)return res.status(503).json({error:"delivery_pricing_database_unavailable"});
    try{
      const [profiles,categories,audit]=await Promise.all([
        database.query(`SELECT dispatch_state,local_fee_kobo,neighbouring_fee_kobo,other_fee_kobo,
          far_distance_fee_kobo,is_active,updated_by,updated_at
          FROM public.store_delivery_pricing_profiles ORDER BY dispatch_state`),
        database.query(`SELECT dispatch_state,destination_state,category,is_active,updated_by,updated_at
          FROM public.store_delivery_state_categories ORDER BY dispatch_state,destination_state`),
        database.query(`SELECT id,entity_type,dispatch_state,destination_state,before_value,after_value,reason,actor,created_at
          FROM public.store_delivery_pricing_audit ORDER BY created_at DESC LIMIT 100`)
      ]);
      return res.status(200).json({profiles:profiles.rows,classifications:categories.rows,audit:audit.rows});
    }catch{return res.status(503).json({error:"national_delivery_pricing_unavailable"});}
  });

  router.patch("/store-fulfilment/national-pricing/profiles/:dispatchState", requireAnyRole(...RateManagerRoles), async (req,res) => {
    res.setHeader("Cache-Control","no-store");
    const dispatchState=canonicalDeliveryState(String(req.params.dispatchState||""));
    const parsed=NationalProfileInputSchema.safeParse(req.body);
    if(!["FCT","KANO","LAGOS"].includes(dispatchState)||!parsed.success)
      return res.status(400).json({error:"invalid_national_delivery_profile"});
    if(!database)return res.status(503).json({error:"delivery_pricing_database_unavailable"});
    let fees:number[];
    try{fees=[
      nairaToKobo(parsed.data.localFeeNaira),
      nairaToKobo(parsed.data.neighbouringFeeNaira),
      nairaToKobo(parsed.data.otherFeeNaira),
      nairaToKobo(parsed.data.farDistanceFeeNaira)
    ];}catch{return res.status(400).json({error:"invalid_delivery_amount"});}
    const actor=String(req.principal?.subject||"command-centre").slice(0,200);
    try{
      const result=await database.query(
        `WITH old_row AS (
           SELECT to_jsonb(p) AS before_value FROM public.store_delivery_pricing_profiles p
           WHERE p.dispatch_state=$1 FOR UPDATE
         ), saved AS (
           INSERT INTO public.store_delivery_pricing_profiles
             (dispatch_state,local_fee_kobo,neighbouring_fee_kobo,other_fee_kobo,far_distance_fee_kobo,is_active,updated_by,updated_at)
           VALUES($1,$2,$3,$4,$5,true,$7,now())
           ON CONFLICT(dispatch_state) DO UPDATE SET
             local_fee_kobo=EXCLUDED.local_fee_kobo,
             neighbouring_fee_kobo=EXCLUDED.neighbouring_fee_kobo,
             other_fee_kobo=EXCLUDED.other_fee_kobo,
             far_distance_fee_kobo=EXCLUDED.far_distance_fee_kobo,
             is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now()
           RETURNING *
         ), logged AS (
           INSERT INTO public.store_delivery_pricing_audit
             (entity_type,dispatch_state,before_value,after_value,reason,actor)
           SELECT 'profile',$1,COALESCE((SELECT before_value FROM old_row),'null'::jsonb),
             to_jsonb(saved),$6,$7 FROM saved
         )
         SELECT * FROM saved`,
        [dispatchState,...fees,parsed.data.reason,actor]
      );
      return res.status(200).json({profile:result.rows[0]});
    }catch{return res.status(503).json({error:"national_delivery_profile_save_failed"});}
  });

  router.put("/store-fulfilment/national-pricing/classifications/:dispatchState", requireAnyRole(...RateManagerRoles), async (req,res) => {
    res.setHeader("Cache-Control","no-store");
    const dispatchState=canonicalDeliveryState(String(req.params.dispatchState||""));
    const parsed=NationalClassificationInputSchema.safeParse(req.body);
    if(!["FCT","KANO","LAGOS"].includes(dispatchState)||!parsed.success)
      return res.status(400).json({error:"invalid_delivery_state_classifications"});
    if(!database)return res.status(503).json({error:"delivery_pricing_database_unavailable"});
    const assignments=parsed.data.assignments.map(item=>({
      destinationState:canonicalDeliveryState(item.destinationState),
      category:item.category
    }));
    if(new Set(assignments.map(item=>item.destinationState)).size!==assignments.length)
      return res.status(400).json({error:"duplicate_destination_state"});
    const actor=String(req.principal?.subject||"command-centre").slice(0,200);
    try{
      const result=await database.query(
        `WITH incoming AS (
           SELECT upper(trim(x.destination_state)) AS destination_state,x.category
           FROM jsonb_to_recordset($2::jsonb) AS x(destination_state text,category text)
         ), old_rows AS (
           SELECT c.destination_state,to_jsonb(c) AS before_value
           FROM public.store_delivery_state_categories c
           JOIN incoming i ON i.destination_state=c.destination_state
           WHERE c.dispatch_state=$1 FOR UPDATE
         ), saved AS (
           INSERT INTO public.store_delivery_state_categories
             (dispatch_state,destination_state,category,is_active,updated_by,updated_at)
           SELECT $1,i.destination_state,i.category,true,$4,now() FROM incoming i
           ON CONFLICT(dispatch_state,destination_state) DO UPDATE SET
             category=EXCLUDED.category,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=now()
           RETURNING *
         ), logged AS (
           INSERT INTO public.store_delivery_pricing_audit
             (entity_type,dispatch_state,destination_state,before_value,after_value,reason,actor)
           SELECT 'classification',$1,s.destination_state,
             COALESCE(o.before_value,'null'::jsonb),to_jsonb(s),$3,$4
           FROM saved s LEFT JOIN old_rows o ON o.destination_state=s.destination_state
         )
         SELECT * FROM saved ORDER BY destination_state`,
        [dispatchState,JSON.stringify(assignments),parsed.data.reason,actor]
      );
      return res.status(200).json({classifications:result.rows});
    }catch{return res.status(503).json({error:"delivery_state_classification_save_failed"});}
  });

  router.get("/store-fulfilment/delivery-rates", requireAnyRole(...RateManagerRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "delivery_rate_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id, dispatch_state, destination_state, dispatch_lga, destination_lga, amount_kobo, eta_label, eta_evidence,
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
      const actor=String(req.principal?.subject||"command-centre").slice(0,200);
      const result = await database.query(
        `WITH old_row AS (
           SELECT to_jsonb(r) AS before_value FROM public.store_delivery_state_rates r
           WHERE lower(trim(r.dispatch_state))=lower($1) AND lower(trim(r.destination_state))=lower($2)
             AND lower(coalesce(r.dispatch_lga,''))=lower($3) AND lower(coalesce(r.destination_lga,''))=lower($4)
             AND r.service_level='normal' FOR UPDATE
         ), saved AS (
           INSERT INTO public.store_delivery_state_rates
             (dispatch_state,destination_state,dispatch_lga,destination_lga,service_level,amount_kobo,
              eta_label,eta_evidence,eta_verified,is_active,updated_at)
           VALUES($1,$2,NULLIF($3,''),NULLIF($4,''),'normal',$5,$6,$7,$8,true,now())
           ON CONFLICT (lower(trim(dispatch_state)), lower(trim(destination_state)), coalesce(lower(trim(dispatch_lga)), ''), coalesce(lower(trim(destination_lga)), ''), service_level)
           DO UPDATE SET amount_kobo=EXCLUDED.amount_kobo,eta_label=EXCLUDED.eta_label,
             eta_evidence=EXCLUDED.eta_evidence,eta_verified=EXCLUDED.eta_verified,is_active=true,updated_at=now()
           RETURNING id,dispatch_state,destination_state,dispatch_lga,destination_lga,amount_kobo,
             eta_label,eta_verified,is_active,updated_at
         ), logged AS (
           INSERT INTO public.store_delivery_pricing_audit
             (entity_type,dispatch_state,destination_state,before_value,after_value,reason,actor)
           SELECT 'lga_override',saved.dispatch_state,saved.destination_state,
             COALESCE(old_row.before_value,'null'::jsonb),to_jsonb(saved),$9,$10
           FROM saved LEFT JOIN old_row ON true
         )
         SELECT * FROM saved`,
        [dispatchState,destinationState,parsed.data.dispatchLga||"",parsed.data.destinationLga||"",amountKobo,
          parsed.data.etaLabel||null,parsed.data.etaEvidence||null,Boolean(parsed.data.etaLabel&&parsed.data.etaEvidence),
          parsed.data.reason,actor],
      );
      return res.status(200).json({ rate: result.rows[0] });
    } catch {
      return res.status(503).json({ error: "delivery_rate_save_failed" });
    }
  });

  router.patch("/store-fulfilment/delivery-rates/:id", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id=UuidSchema.safeParse(req.params.id), parsed=DeliveryRateInputSchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_delivery_rate_update"});
    if(!database)return res.status(503).json({error:"delivery_rate_database_unavailable"});
    let amount:number;try{amount=nairaToKobo(parsed.data.amountNaira);}catch{return res.status(400).json({error:"invalid_delivery_amount"});}
    try{
      const actor=String(req.principal?.subject||"command-centre").slice(0,200);
      const result=await database.query(
        `WITH old_row AS (
           SELECT to_jsonb(r) AS before_value FROM public.store_delivery_state_rates r WHERE r.id=$1 FOR UPDATE
         ), saved AS (
           UPDATE public.store_delivery_state_rates SET dispatch_lga=NULLIF($2,''),destination_lga=NULLIF($3,''),
             amount_kobo=$4,eta_label=$5,eta_evidence=$6,eta_verified=$7,updated_at=now()
           WHERE id=$1 AND service_level='normal'
           RETURNING id,dispatch_state,destination_state,dispatch_lga,destination_lga,amount_kobo,eta_label,eta_verified,is_active,updated_at
         ), logged AS (
           INSERT INTO public.store_delivery_pricing_audit
             (entity_type,dispatch_state,destination_state,before_value,after_value,reason,actor)
           SELECT 'lga_override',saved.dispatch_state,saved.destination_state,
             COALESCE(old_row.before_value,'null'::jsonb),to_jsonb(saved),$8,$9
           FROM saved LEFT JOIN old_row ON true
         )
         SELECT * FROM saved`,
        [id.data,parsed.data.dispatchLga||"",parsed.data.destinationLga||"",amount,parsed.data.etaLabel||null,
          parsed.data.etaEvidence||null,Boolean(parsed.data.etaLabel&&parsed.data.etaEvidence),parsed.data.reason,actor]);
      if(!result.rows[0])return res.status(404).json({error:"delivery_rate_not_found"});
      return res.status(200).json({rate:result.rows[0]});
    }catch{return res.status(503).json({error:"delivery_rate_update_failed"});}
  });
  router.patch("/store-fulfilment/delivery-rates/:id/status", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");
    const id=UuidSchema.safeParse(req.params.id),parsed=DeliveryRateStatusInputSchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_delivery_rate_status"});
    if(!database)return res.status(503).json({error:"delivery_rate_database_unavailable"});
    const actor=String(req.principal?.subject||"command-centre").slice(0,200);
    try{const result=await database.query(
      `WITH old_row AS (
         SELECT to_jsonb(r) AS before_value FROM public.store_delivery_state_rates r WHERE r.id=$1 FOR UPDATE
       ), saved AS (
         UPDATE public.store_delivery_state_rates SET is_active=$2,updated_at=now()
         WHERE id=$1 AND service_level='normal' RETURNING id,dispatch_state,destination_state,is_active,updated_at
       ), logged AS (
         INSERT INTO public.store_delivery_pricing_audit
           (entity_type,dispatch_state,destination_state,before_value,after_value,reason,actor)
         SELECT 'lga_override',saved.dispatch_state,saved.destination_state,
           COALESCE(old_row.before_value,'null'::jsonb),to_jsonb(saved),$3,$4
         FROM saved LEFT JOIN old_row ON true
       )
       SELECT * FROM saved`,[id.data,parsed.data.isActive,parsed.data.reason,actor]);
      if(!result.rows[0])return res.status(404).json({error:"delivery_rate_not_found"});
      return res.status(200).json({rate:result.rows[0]});
    }catch{return res.status(503).json({error:"delivery_rate_status_update_failed"});}
  });
  router.delete("/store-fulfilment/delivery-rates/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");
    const id=UuidSchema.safeParse(req.params.id);if(!id.success)return res.status(400).json({error:"invalid_delivery_rate_id"});
    if(!database)return res.status(503).json({error:"delivery_rate_database_unavailable"});
    try{const result=await database.query(
      `DELETE FROM public.store_delivery_state_rates WHERE id=$1 AND service_level='normal' AND is_active=false RETURNING id`,[id.data]);
      if(!result.rows[0])return res.status(409).json({error:"only_inactive_delivery_rates_can_be_deleted"});
      return res.status(200).json({deleted:true,id:id.data});
    }catch{return res.status(503).json({error:"delivery_rate_delete_failed"});}
  });

  router.post("/internal/store/delivery-quote", async (req,res) => {
    res.setHeader("Cache-Control","no-store");
    const supplied=req.header("x-arftech-store-operations-secret")||"";
    const a=Buffer.from(secret),b=Buffer.from(supplied);
    if(a.length<32||a.length!==b.length||!timingSafeEqual(a,b))
      return res.status(401).json({error:"invalid_store_operations_credentials"});
    const parsed=InternalDeliveryQuoteInputSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"invalid_delivery_quote_request"});
    if(!database)return res.status(503).json({error:"delivery_rate_database_unavailable"});
    const dispatchState=canonicalDeliveryState(parsed.data.dispatchState);
    const destinationState=canonicalDeliveryState(parsed.data.destinationState);
    const destinationLga=parsed.data.destinationLga.trim();
    try{
      const override=await database.query(
        `SELECT amount_kobo,eta_label,eta_evidence,eta_verified,destination_lga
         FROM public.store_delivery_state_rates
         WHERE service_level='normal' AND is_active=true
           AND CASE WHEN lower(trim(dispatch_state)) IN ('fct','federal capital territory','abuja') THEN 'FCT' ELSE upper(trim(dispatch_state)) END=$1
           AND CASE WHEN lower(trim(destination_state)) IN ('fct','federal capital territory','abuja') THEN 'FCT' ELSE upper(trim(destination_state)) END=$2
           AND dispatch_lga IS NULL
           AND (destination_lga IS NULL OR lower(trim(destination_lga))=lower($3))
         ORDER BY (destination_lga IS NOT NULL) DESC,updated_at DESC LIMIT 1`,
        [dispatchState,destinationState,destinationLga]
      );
      if(override.rows[0]){
        const row=override.rows[0],amountKobo=Number(row.amount_kobo);
        if(!Number.isSafeInteger(amountKobo)||amountKobo<1)return res.status(503).json({error:"invalid_configured_delivery_rate"});
        return res.status(200).json({quote:{
          available:true,amountKobo,currency:"NGN",category:"lga_or_state_override",
          rateSource:row.destination_lga?"destination_lga_override":"state_route_override",
          etaLabel:row.eta_verified===true?row.eta_label:null,
          etaEvidence:row.eta_verified===true?row.eta_evidence:null,
          etaVerified:row.eta_verified===true,
          dispatchState,destinationState,destinationLga:destinationLga||null
        }});
      }
      const result=await database.query(
        `SELECT p.dispatch_state,p.local_fee_kobo,p.neighbouring_fee_kobo,p.other_fee_kobo,
           p.far_distance_fee_kobo,p.is_active AS profile_active,c.category,c.is_active AS route_active
         FROM public.store_delivery_pricing_profiles p
         JOIN public.store_delivery_state_categories c
           ON c.dispatch_state=p.dispatch_state
         WHERE p.dispatch_state=$1 AND c.destination_state=$2 LIMIT 1`,
        [dispatchState,destinationState]
      );
      const row=result.rows[0];
      if(!row||row.profile_active!==true||row.route_active!==true||row.category==="unconfigured")
        return res.status(409).json({error:"delivery_route_unconfigured",available:false,
          dispatchState,destinationState,destinationLga:destinationLga||null,
          category:row?.category||"unconfigured"});
      const feeColumn=({
        local:"local_fee_kobo",
        neighbouring:"neighbouring_fee_kobo",
        other:"other_fee_kobo",
        far_distance:"far_distance_fee_kobo"
      } as Record<string,string>)[String(row.category)];
      if(!feeColumn)return res.status(409).json({error:"delivery_route_unconfigured",available:false,category:"unconfigured"});
      const amountKobo=Number(row[feeColumn]);
      if(!Number.isSafeInteger(amountKobo)||amountKobo<1)return res.status(503).json({error:"invalid_configured_delivery_rate"});
      return res.status(200).json({quote:{
        available:true,amountKobo,currency:"NGN",category:row.category,
        rateSource:"national_category",etaLabel:null,etaEvidence:null,etaVerified:false,
        dispatchState,destinationState,destinationLga:destinationLga||null
      }});
    }catch{return res.status(503).json({error:"delivery_quote_unavailable"});}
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

  router.get("/store-fulfilment/free-delivery-entitlements", requireAnyRole("super_admin"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const organisationId = req.principal?.organisationId;
    if (!database || !organisationId) return res.status(503).json({ error: "free_delivery_entitlements_unavailable" });
    try {
      const result = await database.query(
        `SELECT p.id AS product_id,p.name AS product_name,p.verified,p.workflow_status,p.is_published,
                l.id AS location_id,l.state,l.city,l.stock_location,l.dispatch_point,l.stock_quantity,
                l.is_active,l.free_shipping
         FROM public.catalogue_product_locations l
         JOIN public.catalogue_products p ON p.id=l.product_id
         WHERE p.organisation_id=$1::uuid
           AND p.verified=true AND p.workflow_status='approved' AND p.is_published=true
           AND l.is_active=true AND l.stock_quantity>0 AND l.free_shipping=true
           AND ((p.id='4ca0733e-30e8-4158-be16-e124d20f4b42'::uuid AND l.id='1af609f9-ca91-423f-9dcf-7bbda74c6724'::uuid)
             OR (p.id='fe243086-6608-4e72-8be0-0b8d09e9af28'::uuid AND l.id='0e01296a-404a-4c1b-b27b-4c7e5471be42'::uuid))
         ORDER BY p.name`,
        [organisationId],
      );
      return res.status(200).json({ entitlements: result.rows, checkedAt: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "free_delivery_entitlements_unavailable" }); }
  });

  // One-time recovery action for the two already-paid Paystack checkout attempts.
  // References are fixed server-side; the browser cannot submit arbitrary references or payment status.
  router.post("/store-fulfilment/payments/reconcile-existing", requireAnyRole("super_admin"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!baseUrl || secret.length < 32) {
      return res.status(503).json({ error: "store_payment_reconciliation_not_configured" });
    }
    const references = [
      "arfstore_f30c284e818e44868cfc3c90f322b15b",
      "arfstore_7b351cc7492949c98f09b2687f8e9052",
    ];
    try {
      const response = await fetcher(baseUrl + "/api/internal/store/payments/reconcile", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "x-arftech-store-operations-secret": secret,
          "x-arftech-store-operator": String(req.principal?.subject || "command-centre-super-admin").slice(0, 200),
        },
        body: JSON.stringify({ references }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await response.json().catch(() => ({})) as { results?: Array<{ reference_suffix?: string; status?: string; error?: string }>; error?: string };
      if (!response.ok || !Array.isArray(data.results)) {
        return res.status(response.status >= 400 && response.status < 500 ? response.status : 502)
          .json({ error: data.error || "store_payment_reconciliation_failed" });
      }

      // A paid transaction whose original reservation expired must use the
      // platform's dedicated recovery endpoint. That endpoint re-reserves and
      // commits through the catalogue stock service; it never edits stock rows.
      const orderByReferenceSuffix: Record<string, string> = {
        f322b15b: "67320431-3b9d-4dc4-bedf-d5aeb2df8dc4",
        "7f8e9052": "260c8aa5-1717-4592-a6b7-198d938dda4d",
      };
      const results = await Promise.all(data.results.map(async result => {
        if (result.status !== "error" || result.error !== "paid_order_requires_stock_reconciliation") return result;
        const orderId = orderByReferenceSuffix[result.reference_suffix || ""];
        if (!orderId) return result;
        try {
          const stockResponse = await fetcher(baseUrl + "/api/internal/store/orders/" + orderId + "/reconcile-stock", {
            method: "POST",
            headers: {
              accept: "application/json",
              "content-type": "application/json",
              "x-arftech-store-operations-secret": secret,
            },
            body: JSON.stringify({ orderId }),
            signal: AbortSignal.timeout(30000),
          });
          const stockData = await stockResponse.json().catch(() => ({})) as { status?: string; error?: string };
          return stockResponse.ok
            ? { ...result, status: stockData.status || "stock_reconciled", stock: stockData.status || "committed" }
            : { ...result, stock_error: stockData.error || "stock_reconciliation_failed" };
        } catch {
          return { ...result, stock_error: "stock_reconciliation_unavailable" };
        }
      }));
      return res.status(200).json({ results, checkedAt: new Date().toISOString() });
    } catch {
      return res.status(502).json({ error: "store_payment_reconciliation_unavailable" });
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
    try { amountKobo = quoteNairaToKobo(input.amountNaira); }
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


  // Collection points and logistics partners are deliberately inactive until
  // an executive/super-admin records an explicit approval decision.
  const CollectionPointInputSchema = z.object({
    name: z.string().trim().min(2).max(120),
    address: z.string().trim().min(5).max(300),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(80),
    postcode: z.string().trim().max(20).optional().default(""),
    contactName: z.string().trim().max(120).optional().default(""),
    contactPhone: z.string().trim().max(40).optional().default(""),
    operatingHours: z.string().trim().max(160).optional().default(""),
  }).strict();
  const LogisticsPartnerInputSchema = z.object({
    legalName: z.string().trim().min(2).max(160),
    displayName: z.string().trim().min(2).max(120),
    serviceAreas: z.array(z.string().trim().min(2).max(80)).min(1).max(37),
    serviceLgas: z.array(z.string().trim().min(3).max(180)).max(774).optional().default([]),
    serviceLevels: z.array(z.enum(["fast", "normal", "free"])).min(1).max(3),
    contactName: z.string().trim().min(2).max(120),
    contactEmail: z.string().trim().email().max(254).optional().or(z.literal("")),
    contactPhone: z.string().trim().min(7).max(40),
    agreementReference: z.string().trim().max(120).optional().default(""),
    insuranceReference: z.string().trim().max(120).optional().default(""),
  }).strict();
  const GovernanceDecisionSchema = z.object({
    status: z.enum(["approved", "suspended", "rejected"]),
  }).strict();
  const DeliveryAgreementInputSchema = z.object({
    agreementCode: z.string().trim().min(3).max(80),
    customerReference: z.string().trim().min(2).max(160),
    customerName: z.string().trim().min(2).max(160),
    dispatchState: z.string().trim().min(2).max(80),
    destinationState: z.string().trim().min(2).max(80),
    dispatchLga: z.string().trim().max(100).optional().default(""),
    destinationLga: z.string().trim().max(100).optional().default(""),
    serviceLevel: z.enum(["fast", "normal", "free"]),
    minimumUnits: z.number().int().min(1).max(1000000),
    maximumUnits: z.number().int().min(1).max(1000000).nullable().optional(),
    ratePerUnitNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
    fixedFeeNaira: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).optional().default("0"),
    validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().trim().max(500).optional().default(""),
  }).strict().refine(v => !v.maximumUnits || v.maximumUnits >= v.minimumUnits, {message:"Maximum units must be at least minimum units"})
    .refine(v => v.validUntil >= v.validFrom, {message:"Agreement end date must not precede start date"});
  const BulkDeliveryQuoteSchema = z.object({
    agreementCode: z.string().trim().min(3).max(80),
    customerReference: z.string().trim().min(2).max(160),
    dispatchState: z.string().trim().min(2).max(80),
    destinationState: z.string().trim().min(2).max(80),
    dispatchLga: z.string().trim().max(100).optional().default(""),
    destinationLga: z.string().trim().max(100).optional().default(""),
    serviceLevel: z.enum(["fast", "normal", "free"]),
    quantity: z.number().int().min(1).max(1000000),
  }).strict();

  router.get("/store-fulfilment/collection-points", requireAnyRole(...StaffRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "collection_point_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id, name, address, city, state, postcode, contact_name, contact_phone,
                operating_hours, status, is_active, approved_at, created_at, updated_at
         FROM public.store_collection_points ORDER BY created_at DESC`,
      );
      return res.status(200).json({ collectionPoints: result.rows });
    } catch { return res.status(503).json({ error: "collection_points_unavailable" }); }
  });

  router.post("/store-fulfilment/collection-points", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed = CollectionPointInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_collection_point" });
    if (!database) return res.status(503).json({ error: "collection_point_database_unavailable" });
    try {
      const p = parsed.data;
      const result = await database.query(
        `INSERT INTO public.store_collection_points
          (name,address,city,state,postcode,contact_name,contact_phone,operating_hours,created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id,name,address,city,state,postcode,contact_name,contact_phone,
                   operating_hours,status,is_active,created_at`,
        [p.name,p.address,p.city,p.state.toUpperCase(),p.postcode || null,p.contactName || null,
          p.contactPhone || null,p.operatingHours || null,String(req.principal?.subject || "unknown").slice(0,200)],
      );
      return res.status(201).json({ collectionPoint: result.rows[0] });
    } catch { return res.status(503).json({ error: "collection_point_creation_failed" }); }
  });

  router.patch("/store-fulfilment/collection-points/:id/status", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id = UuidSchema.safeParse(req.params.id);
    const parsed = GovernanceDecisionSchema.safeParse(req.body);
    if (!id.success || !parsed.success) return res.status(400).json({ error: "invalid_collection_point_decision" });
    if (!database) return res.status(503).json({ error: "collection_point_database_unavailable" });
    try {
      const result = await database.query(
        `UPDATE public.store_collection_points
         SET status=$2, is_active=($2='approved'),
             approved_by=CASE WHEN $2='approved' THEN $3 ELSE NULL END,
             approved_at=CASE WHEN $2='approved' THEN now() ELSE NULL END, updated_at=now()
         WHERE id=$1 RETURNING id,name,status,is_active,approved_by,approved_at,updated_at`,
        [id.data,parsed.data.status,String(req.principal?.subject || "unknown").slice(0,200)],
      );
      if (!result.rows[0]) return res.status(404).json({ error: "collection_point_not_found" });
      return res.status(200).json({ collectionPoint: result.rows[0] });
    } catch { return res.status(503).json({ error: "collection_point_decision_failed" }); }
  });

  router.patch("/store-fulfilment/collection-points/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");
    const id=UuidSchema.safeParse(req.params.id),p=CollectionPointInputSchema.safeParse(req.body);
    if(!id.success||!p.success)return res.status(400).json({error:"invalid_collection_point_update"});
    if(!database)return res.status(503).json({error:"collection_point_database_unavailable"});
    try{const v=p.data;const result=await database.query(
      `UPDATE public.store_collection_points SET name=$2,address=$3,city=$4,state=$5,postcode=$6,
       contact_name=$7,contact_phone=$8,operating_hours=$9,updated_at=now()
       WHERE id=$1 RETURNING id,name,address,city,state,postcode,contact_name,contact_phone,operating_hours,status,is_active,updated_at`,
      [id.data,v.name,v.address,v.city,v.state.toUpperCase(),v.postcode||null,v.contactName||null,v.contactPhone||null,v.operatingHours||null]);
      if(!result.rows[0])return res.status(404).json({error:"collection_point_not_found"});
      return res.status(200).json({collectionPoint:result.rows[0]});
    }catch{return res.status(503).json({error:"collection_point_update_failed"});}
  });
  router.delete("/store-fulfilment/collection-points/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");const id=UuidSchema.safeParse(req.params.id);
    if(!id.success)return res.status(400).json({error:"invalid_collection_point_id"});
    if(!database)return res.status(503).json({error:"collection_point_database_unavailable"});
    try{const result=await database.query(
      `DELETE FROM public.store_collection_points WHERE id=$1 AND is_active=false AND status IN ('pending_approval','rejected','suspended') RETURNING id`,[id.data]);
      if(!result.rows[0])return res.status(409).json({error:"only_inactive_unapproved_collection_points_can_be_deleted"});
      return res.status(200).json({deleted:true,id:id.data});
    }catch{return res.status(503).json({error:"collection_point_delete_failed"});}
  });

  router.get("/store-fulfilment/logistics-partners", requireAnyRole(...StaffRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "logistics_partner_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id,legal_name,display_name,service_areas,service_lgas,service_levels,contact_name,
                contact_email,contact_phone,agreement_reference,insurance_reference,
                status,is_active,approved_at,created_at,updated_at
         FROM public.store_logistics_partners ORDER BY created_at DESC`,
      );
      return res.status(200).json({ logisticsPartners: result.rows });
    } catch { return res.status(503).json({ error: "logistics_partners_unavailable" }); }
  });

  router.post("/store-fulfilment/logistics-partners", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed = LogisticsPartnerInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_logistics_partner" });
    if (!database) return res.status(503).json({ error: "logistics_partner_database_unavailable" });
    try {
      const p = parsed.data;
      const result = await database.query(
        `INSERT INTO public.store_logistics_partners
          (legal_name,display_name,service_areas,service_lgas,service_levels,contact_name,contact_email,
           contact_phone,agreement_reference,insurance_reference,created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id,legal_name,display_name,service_areas,service_lgas,service_levels,contact_name,
                   contact_email,contact_phone,agreement_reference,insurance_reference,status,is_active,created_at`,
        [p.legalName,p.displayName,p.serviceAreas,p.serviceLgas,p.serviceLevels,p.contactName,p.contactEmail || null,
          p.contactPhone,p.agreementReference || null,p.insuranceReference || null,
          String(req.principal?.subject || "unknown").slice(0,200)],
      );
      return res.status(201).json({ logisticsPartner: result.rows[0] });
    } catch { return res.status(503).json({ error: "logistics_partner_creation_failed" }); }
  });

  router.patch("/store-fulfilment/logistics-partners/:id/status", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id = UuidSchema.safeParse(req.params.id);
    const parsed = GovernanceDecisionSchema.safeParse(req.body);
    if (!id.success || !parsed.success) return res.status(400).json({ error: "invalid_logistics_partner_decision" });
    if (!database) return res.status(503).json({ error: "logistics_partner_database_unavailable" });
    try {
      const result = await database.query(
        `UPDATE public.store_logistics_partners
         SET status=$2, is_active=($2='approved'),
             approved_by=CASE WHEN $2='approved' THEN $3 ELSE NULL END,
             approved_at=CASE WHEN $2='approved' THEN now() ELSE NULL END, updated_at=now()
         WHERE id=$1 RETURNING id,display_name,status,is_active,approved_by,approved_at,updated_at`,
        [id.data,parsed.data.status,String(req.principal?.subject || "unknown").slice(0,200)],
      );
      if (!result.rows[0]) return res.status(404).json({ error: "logistics_partner_not_found" });
      return res.status(200).json({ logisticsPartner: result.rows[0] });
    } catch { return res.status(503).json({ error: "logistics_partner_decision_failed" }); }
  });


  router.patch("/store-fulfilment/logistics-partners/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");const id=UuidSchema.safeParse(req.params.id),p=LogisticsPartnerInputSchema.safeParse(req.body);
    if(!id.success||!p.success)return res.status(400).json({error:"invalid_logistics_partner_update"});
    if(!database)return res.status(503).json({error:"logistics_partner_database_unavailable"});
    try{const v=p.data;const result=await database.query(
      `UPDATE public.store_logistics_partners SET legal_name=$2,display_name=$3,service_areas=$4,service_lgas=$5,service_levels=$6,
       contact_name=$7,contact_email=$8,contact_phone=$9,agreement_reference=$10,insurance_reference=$11,updated_at=now()
       WHERE id=$1 RETURNING id,legal_name,display_name,service_areas,service_lgas,service_levels,contact_name,contact_email,contact_phone,agreement_reference,insurance_reference,status,is_active,updated_at`,
      [id.data,v.legalName,v.displayName,v.serviceAreas,v.serviceLgas,v.serviceLevels,v.contactName,v.contactEmail||null,v.contactPhone,v.agreementReference||null,v.insuranceReference||null]);
      if(!result.rows[0])return res.status(404).json({error:"logistics_partner_not_found"});
      return res.status(200).json({logisticsPartner:result.rows[0]});
    }catch{return res.status(503).json({error:"logistics_partner_update_failed"});}
  });
  router.delete("/store-fulfilment/logistics-partners/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");const id=UuidSchema.safeParse(req.params.id);
    if(!id.success)return res.status(400).json({error:"invalid_logistics_partner_id"});
    if(!database)return res.status(503).json({error:"logistics_partner_database_unavailable"});
    try{const result=await database.query(
      `DELETE FROM public.store_logistics_partners WHERE id=$1 AND is_active=false AND status IN ('pending_approval','rejected','suspended') RETURNING id`,[id.data]);
      if(!result.rows[0])return res.status(409).json({error:"only_inactive_unapproved_logistics_partners_can_be_deleted"});
      return res.status(200).json({deleted:true,id:id.data});
    }catch{return res.status(503).json({error:"logistics_partner_delete_failed"});}
  });

  router.get("/store-fulfilment/delivery-agreements", requireAnyRole(...StaffRoles), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "delivery_agreement_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id,agreement_code,customer_reference,customer_name,dispatch_state,destination_state,dispatch_lga,destination_lga,
                service_level,minimum_units,maximum_units,rate_per_unit_kobo,fixed_fee_kobo,
                valid_from,valid_until,notes,status,is_active,approved_at,created_at,updated_at
         FROM public.store_delivery_agreements ORDER BY created_at DESC`,
      );
      return res.status(200).json({ agreements: result.rows });
    } catch { return res.status(503).json({ error: "delivery_agreements_unavailable" }); }
  });

  router.post("/store-fulfilment/delivery-agreements", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed = DeliveryAgreementInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_delivery_agreement" });
    if (!database) return res.status(503).json({ error: "delivery_agreement_database_unavailable" });
    let rate: number, fixed: number;
    try { rate=quoteNairaToKobo(parsed.data.ratePerUnitNaira); fixed=quoteNairaToKobo(parsed.data.fixedFeeNaira); }
    catch { return res.status(400).json({ error: "invalid_delivery_agreement_amount" }); }
    if ((parsed.data.serviceLevel === "free" && (rate !== 0 || fixed !== 0)) || (parsed.data.serviceLevel !== "free" && rate === 0)) return res.status(400).json({ error: "free_delivery_agreement_requires_zero_fees" });
    const p=parsed.data;
    const dispatch=p.dispatchState.replace(/\s+/g," ").toUpperCase();
    const destination=p.destinationState.replace(/\s+/g," ").toUpperCase();
    try {
      const result=await database.query(
        `INSERT INTO public.store_delivery_agreements
          (agreement_code,customer_reference,customer_name,dispatch_state,destination_state,dispatch_lga,destination_lga,
           service_level,minimum_units,maximum_units,rate_per_unit_kobo,fixed_fee_kobo,
           valid_from,valid_until,notes,created_by)
         VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),NULLIF($7,''),$8,$9,$10,$11,$12,$13::date,$14::date,$15,$16)
         RETURNING id,agreement_code,customer_reference,customer_name,dispatch_state,destination_state,dispatch_lga,destination_lga,
                   service_level,minimum_units,maximum_units,rate_per_unit_kobo,fixed_fee_kobo,
                   valid_from,valid_until,status,is_active,created_at`,
        [p.agreementCode,p.customerReference,p.customerName,dispatch,destination,p.dispatchLga||"",p.destinationLga||"",p.serviceLevel,
          p.minimumUnits,p.maximumUnits ?? null,rate,fixed,p.validFrom,p.validUntil,p.notes || null,
          String(req.principal?.subject || "unknown").slice(0,200)],
      );
      return res.status(201).json({ agreement: result.rows[0] });
    } catch { return res.status(503).json({ error: "delivery_agreement_creation_failed" }); }
  });

  router.patch("/store-fulfilment/delivery-agreements/:id/status", requireAnyRole(...RateManagerRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id=UuidSchema.safeParse(req.params.id), parsed=GovernanceDecisionSchema.safeParse(req.body);
    if (!id.success || !parsed.success) return res.status(400).json({ error: "invalid_delivery_agreement_decision" });
    if (!database) return res.status(503).json({ error: "delivery_agreement_database_unavailable" });
    try {
      const result=await database.query(
        `UPDATE public.store_delivery_agreements
         SET status=$2,is_active=($2='approved'),
             approved_by=CASE WHEN $2='approved' THEN $3 ELSE NULL END,
             approved_at=CASE WHEN $2='approved' THEN now() ELSE NULL END,updated_at=now()
         WHERE id=$1 RETURNING id,agreement_code,status,is_active,approved_by,approved_at,updated_at`,
        [id.data,parsed.data.status,String(req.principal?.subject || "unknown").slice(0,200)],
      );
      if (!result.rows[0]) return res.status(404).json({ error: "delivery_agreement_not_found" });
      return res.status(200).json({ agreement: result.rows[0] });
    } catch { return res.status(503).json({ error: "delivery_agreement_decision_failed" }); }
  });

  router.patch("/store-fulfilment/delivery-agreements/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");const id=UuidSchema.safeParse(req.params.id),p=DeliveryAgreementInputSchema.safeParse(req.body);
    if(!id.success||!p.success)return res.status(400).json({error:"invalid_delivery_agreement_update"});
    if(!database)return res.status(503).json({error:"delivery_agreement_database_unavailable"});
    let rate:number,fixed:number;try{rate=quoteNairaToKobo(p.data.ratePerUnitNaira);fixed=quoteNairaToKobo(p.data.fixedFeeNaira);}catch{return res.status(400).json({error:"invalid_delivery_agreement_amount"});}
    if ((p.data.serviceLevel === "free" && (rate !== 0 || fixed !== 0)) || (p.data.serviceLevel !== "free" && rate === 0)) return res.status(400).json({error:"free_delivery_agreement_requires_zero_fees"});
    const v=p.data;
    try{const result=await database.query(
      `UPDATE public.store_delivery_agreements SET agreement_code=$2,customer_reference=$3,customer_name=$4,
       dispatch_state=$5,destination_state=$6,dispatch_lga=NULLIF($7,''),destination_lga=NULLIF($8,''),service_level=$9,minimum_units=$10,maximum_units=$11,
       rate_per_unit_kobo=$12,fixed_fee_kobo=$13,valid_from=$14::date,valid_until=$15::date,notes=$16,
       status=CASE WHEN status='approved' THEN 'pending_approval' ELSE status END,is_active=false,
       approved_by=NULL,approved_at=NULL,updated_at=now()
       WHERE id=$1 RETURNING id,agreement_code,status,is_active,updated_at`,
      [id.data,v.agreementCode,v.customerReference,v.customerName,v.dispatchState.toUpperCase(),v.destinationState.toUpperCase(),v.dispatchLga||"",v.destinationLga||"",v.serviceLevel,v.minimumUnits,v.maximumUnits??null,rate,fixed,v.validFrom,v.validUntil,v.notes||null]);
      if(!result.rows[0])return res.status(404).json({error:"delivery_agreement_not_found"});
      return res.status(200).json({agreement:result.rows[0]});
    }catch{return res.status(503).json({error:"delivery_agreement_update_failed"});}
  });
  router.delete("/store-fulfilment/delivery-agreements/:id", requireAnyRole(...RateManagerRoles), async (req,res)=>{
    res.setHeader("Cache-Control","no-store");const id=UuidSchema.safeParse(req.params.id);
    if(!id.success)return res.status(400).json({error:"invalid_delivery_agreement_id"});
    if(!database)return res.status(503).json({error:"delivery_agreement_database_unavailable"});
    try{const result=await database.query(
      `DELETE FROM public.store_delivery_agreements WHERE id=$1 AND is_active=false AND status IN ('pending_approval','rejected','suspended') RETURNING id`,[id.data]);
      if(!result.rows[0])return res.status(409).json({error:"only_inactive_unapproved_delivery_agreements_can_be_deleted"});
      return res.status(200).json({deleted:true,id:id.data});
    }catch{return res.status(503).json({error:"delivery_agreement_delete_failed"});}
  });

  router.post("/store-fulfilment/bulk-delivery-quote", requireAnyRole(...StaffRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed=BulkDeliveryQuoteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_bulk_delivery_quote" });
    if (!database) return res.status(503).json({ error: "delivery_agreement_database_unavailable" });
    const p=parsed.data;
    try {
      const result=await database.query(
        `SELECT id,agreement_code,customer_reference,customer_name,dispatch_state,destination_state,
                service_level,minimum_units,maximum_units,rate_per_unit_kobo,fixed_fee_kobo,
                (rate_per_unit_kobo * $8::bigint + fixed_fee_kobo) AS total_kobo,
                valid_from,valid_until
         FROM public.store_delivery_agreements
         WHERE agreement_code=$1 AND customer_reference=$2
           AND dispatch_state=$3 AND destination_state=$4
           AND (dispatch_lga IS NULL OR lower(trim(dispatch_lga))=lower(trim($5)))
           AND (destination_lga IS NULL OR lower(trim(destination_lga))=lower(trim($6)))
           AND service_level=$7
           AND status='approved' AND is_active=true
           AND CURRENT_DATE BETWEEN valid_from AND valid_until
           AND $8 >= minimum_units AND (maximum_units IS NULL OR $8 <= maximum_units)
         ORDER BY (dispatch_lga IS NOT NULL)::int + (destination_lga IS NOT NULL)::int DESC
         LIMIT 2`,
        [p.agreementCode,p.customerReference,p.dispatchState.replace(/\s+/g," ").toUpperCase(),
          p.destinationState.replace(/\s+/g," ").toUpperCase(),p.dispatchLga||"",p.destinationLga||"",p.serviceLevel,p.quantity],
      );
      if (result.rows.length===0) return res.status(409).json({ error: "no_matching_approved_delivery_agreement" });
      if (result.rows.length!==1) return res.status(409).json({ error: "ambiguous_delivery_agreement" });
      return res.status(200).json({ quote: { ...result.rows[0], quantity:p.quantity, currency:"NGN" } });
    } catch { return res.status(503).json({ error: "bulk_delivery_quote_unavailable" }); }
  });


  // Narrow read-only feeds for the customer platform. Only approved, active
  // records are exposed, and the shared operations secret is compared safely.
  const operationsFeedAuthorized = (req: express.Request): boolean => {
    const supplied = req.header("x-arftech-store-operations-secret") || "";
    const expected = Buffer.from(secret);
    const received = Buffer.from(supplied);
    return expected.length >= 32 && expected.length === received.length && timingSafeEqual(expected, received);
  };

  // Customer-safe read-only directory. Only explicitly approved, active collection points are exposed.
  router.get("/store/collection-points", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "collection_point_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id,name,address,city,state,postcode,operating_hours
         FROM public.store_collection_points
         WHERE status='approved' AND is_active=true
         ORDER BY state,city,name`,
      );
      return res.status(200).json({ collectionPoints: result.rows, checkedAt: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "collection_points_unavailable" }); }
  });

  router.get("/internal/store/collection-points", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!operationsFeedAuthorized(req)) return res.status(401).json({ error: "invalid_store_operations_credentials" });
    if (!database) return res.status(503).json({ error: "collection_point_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id,name,address,city,state,postcode,operating_hours,status,is_active
         FROM public.store_collection_points
         WHERE status='approved' AND is_active=true
         ORDER BY state,city,name`,
      );
      return res.status(200).json({ collectionPoints: result.rows, checkedAt: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "collection_points_unavailable" }); }
  });

  router.get("/internal/store/logistics-partners", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!operationsFeedAuthorized(req)) return res.status(401).json({ error: "invalid_store_operations_credentials" });
    if (!database) return res.status(503).json({ error: "logistics_partner_database_unavailable" });
    try {
      const result = await database.query(
        `SELECT id,legal_name,display_name,service_areas,service_levels,status,is_active
         FROM public.store_logistics_partners
         WHERE status='approved' AND is_active=true
         ORDER BY display_name`,
      );
      return res.status(200).json({ logisticsPartners: result.rows, checkedAt: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "logistics_partners_unavailable" }); }
  });

  router.use(createCatalogueInventoryBatchRouter(database));

  return router;
}
