import express from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

const StaffRoles = ["super_admin", "executive", "division_lead", "staff"] as const;
const BatchApproverRoles = ["super_admin", "executive"] as const;
const UuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
interface BatchDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

const BatchRegistrationSchema = z.object({
  productId: UuidSchema,
  locationId: UuidSchema,
  lotNumber: z.string().trim().min(1).max(120),
  supplierName: z.string().trim().min(2).max(180).optional().default(""),
  supplierReference: z.string().trim().max(120).optional().default(""),
  manufacturedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  receivedQuantity: z.number().int().min(1).max(100000000),
  notes: z.string().trim().max(1000).optional().default(""),
  reason: z.string().trim().min(8).max(500),
}).strict().refine(value => !value.manufacturedOn || !value.expiresOn || value.expiresOn >= value.manufacturedOn, {
  message: "Expiry date must not precede manufacturing date",
});
const BatchDecisionSchema = z.object({
  status: z.enum(["verified", "quarantined", "rejected"]),
  reason: z.string().trim().min(8).max(500),
}).strict();

export function createCatalogueInventoryBatchRouter(database?: BatchDatabase) {
  const router = express.Router();

  router.get("/store-fulfilment/inventory-batches", requireAnyRole(...StaffRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database) return res.status(503).json({ error: "inventory_batch_database_unavailable" });
    const productId = req.query.productId === undefined ? undefined : UuidSchema.safeParse(req.query.productId);
    const locationId = req.query.locationId === undefined ? undefined : UuidSchema.safeParse(req.query.locationId);
    if (productId && !productId.success || locationId && !locationId.success) {
      return res.status(400).json({ error: "invalid_inventory_batch_filter" });
    }
    try {
      const result = await database.query(
        `SELECT b.id,b.product_id,b.location_id,p.name AS product_name,
                l.state,l.city,l.stock_location,l.dispatch_point,
                b.lot_number,b.supplier_name,b.supplier_reference,
                b.manufactured_on,b.expires_on,b.received_quantity,b.status,b.notes,
                b.created_by,b.verified_by,b.verified_at,b.created_at,b.updated_at,
                COALESCE(allocated.allocated_quantity,0)::int AS allocated_quantity,
                GREATEST(b.received_quantity-COALESCE(allocated.allocated_quantity,0),0)::int AS unallocated_quantity,
                (b.expires_on IS NOT NULL AND b.expires_on < CURRENT_DATE) AS is_expired
         FROM public.catalogue_product_inventory_batches b
         JOIN public.catalogue_products p ON p.id=b.product_id
         JOIN public.catalogue_product_locations l
           ON l.product_id=b.product_id AND l.id=b.location_id
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(a.quantity),0)::int AS allocated_quantity
           FROM public.catalogue_product_inventory_batch_dispatch_allocations a
           JOIN public.catalogue_product_inventory_batch_dispatches d ON d.id=a.dispatch_id
           WHERE a.batch_id=b.id AND d.status IN ('pending','committed')
         ) allocated ON true
         WHERE ($1::uuid IS NULL OR b.product_id=$1)
           AND ($2::uuid IS NULL OR b.location_id=$2)
         ORDER BY b.created_at DESC LIMIT 500`,
        [productId?.data || null, locationId?.data || null],
      );
      return res.status(200).json({ batches: result.rows, checkedAt: new Date().toISOString() });
    } catch { return res.status(503).json({ error: "inventory_batches_unavailable" }); }
  });

  router.post("/store-fulfilment/inventory-batches", requireAnyRole(...StaffRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed = BatchRegistrationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "invalid_inventory_batch" });
    if (!database) return res.status(503).json({ error: "inventory_batch_database_unavailable" });
    const p = parsed.data;
    const actor = String(req.principal?.subject || "unknown").slice(0, 200);
    try {
      const result = await database.query(
        `WITH saved AS (
           INSERT INTO public.catalogue_product_inventory_batches
             (product_id,location_id,lot_number,supplier_name,supplier_reference,
              manufactured_on,expires_on,received_quantity,notes,created_by)
           SELECT $1,$2,$3,NULLIF($4,''),NULLIF($5,''),$6::date,$7::date,$8,NULLIF($9,''),$10
           WHERE EXISTS (
             SELECT 1 FROM public.catalogue_product_locations l
             JOIN public.catalogue_products p ON p.id=l.product_id
             WHERE l.product_id=$1 AND l.id=$2 AND l.is_active=true
           )
           RETURNING *
         ), logged AS (
           INSERT INTO public.catalogue_product_inventory_batch_audit
             (batch_id,action,before_value,after_value,reason,actor)
           SELECT id,'registered',NULL,to_jsonb(saved),$11,$10 FROM saved
         )
         SELECT * FROM saved`,
        [p.productId,p.locationId,p.lotNumber,p.supplierName,p.supplierReference,
          p.manufacturedOn || null,p.expiresOn || null,p.receivedQuantity,p.notes,actor,p.reason],
      );
      if (!result.rows[0]) return res.status(409).json({ error: "active_product_dispatch_location_not_found" });
      return res.status(201).json({ batch: result.rows[0], stockQuantityChanged: false });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        return res.status(409).json({ error: "duplicate_product_location_lot_number" });
      }
      return res.status(503).json({ error: "inventory_batch_registration_failed" });
    }
  });

  router.patch("/store-fulfilment/inventory-batches/:id/decision", requireAnyRole(...BatchApproverRoles), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id = UuidSchema.safeParse(req.params.id);
    const parsed = BatchDecisionSchema.safeParse(req.body);
    if (!id.success || !parsed.success) return res.status(400).json({ error: "invalid_inventory_batch_decision" });
    if (!database) return res.status(503).json({ error: "inventory_batch_database_unavailable" });
    const actor = String(req.principal?.subject || "unknown").slice(0, 200);
    try {
      const result = await database.query(
        `WITH old_row AS (
           SELECT b.* FROM public.catalogue_product_inventory_batches b
           WHERE b.id=$1 FOR UPDATE
         ), saved AS (
           UPDATE public.catalogue_product_inventory_batches b
           SET status=$2,
               verified_by=CASE WHEN $2='verified' THEN $4 ELSE NULL END,
               verified_at=CASE WHEN $2='verified' THEN now() ELSE NULL END,
               updated_at=now()
           FROM old_row o
           WHERE b.id=o.id
             AND o.status <> 'rejected'
             AND ($2 <> 'verified' OR (o.status IN ('pending_verification','quarantined')
                  AND (o.expires_on IS NULL OR o.expires_on >= CURRENT_DATE)))
             AND ($2 <> 'quarantined' OR o.status IN ('pending_verification','verified','quarantined'))
             AND ($2 <> 'rejected' OR o.status IN ('pending_verification','quarantined'))
           RETURNING b.*
         ), logged AS (
           INSERT INTO public.catalogue_product_inventory_batch_audit
             (batch_id,action,before_value,after_value,reason,actor)
           SELECT saved.id,$2,to_jsonb(old_row),to_jsonb(saved),$3,$4
           FROM saved JOIN old_row ON old_row.id=saved.id
         )
         SELECT * FROM saved`,
        [id.data,parsed.data.status,parsed.data.reason,actor],
      );
      if (!result.rows[0]) return res.status(409).json({ error: "inventory_batch_decision_not_permitted_or_batch_expired" });
      return res.status(200).json({ batch: result.rows[0] });
    } catch { return res.status(503).json({ error: "inventory_batch_decision_failed" }); }
  });

  return router;
}
