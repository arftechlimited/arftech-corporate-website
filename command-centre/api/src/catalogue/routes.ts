import { randomUUID } from "node:crypto";
import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";
import { requireAnyRole, requireAuthenticated } from "../security/authorization.js";
import type { ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { PublicEnquiryNotifier } from "./public-enquiry-notifier.js";

interface CatalogueDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: ApprovalTransaction) => Promise<T>): Promise<T>;
}
const roles = ["super_admin", "executive", "division_lead", "project_manager", "staff"] as const;
const categories = ["Agriculture", "Health and wellness", "Phones and accessories", "ICT infrastructure", "General Products & Supplies"] as const;

function safeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
        host === "127.0.0.1" || host === "::1" || host.startsWith("10.") ||
        host.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        host === "0.0.0.0" || host === "169.254.169.254") return false;
    return true;
  } catch { return false; }
}
const httpsUrl = z.string().trim().url().max(2048).refine(safeHttpsUrl, "Use a public HTTPS URL.");
const wordCount = (value: string) => value.trim().split(/\s+/u).filter(Boolean).length;
const maxWords = (limit: number, label: string) => z.string().trim().max(limit * 40).refine(value => wordCount(value) <= limit, `${label} must not exceed ${limit} words.`);
const SpecificationsSchema = z.object({
  fullDescription: maxWords(1000, "Full description").optional(),
  keyFeatures: z.array(z.string().trim().min(1).max(500)).max(15).optional(),
  keyBenefits: z.array(z.string().trim().min(1).max(500)).max(15).optional(),
  applicationInstructions: maxWords(500, "Application instructions").optional(),
  safetyInformation: maxWords(500, "Safety information").optional(),
  technicalSpecifications: z.string().trim().max(12000).optional(),
}).passthrough();
export const ProductInputSchema = z.object({
  category: z.enum(categories),
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().min(10).max(4000).refine(value => wordCount(value) <= 150, "Short description must not exceed 150 words."),
  specifications: SpecificationsSchema.default({}),
  imageUrls: z.array(httpsUrl).max(3).default([]),
  videoUrl: httpsUrl.optional().or(z.literal("")),
  brochureUrl: httpsUrl.optional().or(z.literal("")),
  price: z.union([z.number().positive().finite(), z.string().regex(/^\d{1,12}(\.\d{1,2})?$/)]).optional(),
  stockQuantity: z.number().int().min(0).max(100000000).default(0),
});
type ProductInput = z.infer<typeof ProductInputSchema>;

interface ProductRow {
  id: string; category: string; name: string; description: string;
  specifications: Record<string, unknown>; image_urls: string[];
  video_url: string | null; brochure_url: string | null; price: string | null;
  currency: string; availability: string; stock_quantity: number; verified: boolean; payment_enabled: boolean;
  workflow_status: string; is_published: boolean; created_at: Date | string; updated_at: Date | string;
}
const productSelect = `id,category,name,description,specifications,image_urls,video_url,brochure_url,
  price::text AS price,currency,availability,stock_quantity,verified,payment_enabled,workflow_status,is_published,created_at,updated_at`;
function present(row: ProductRow) {
  return { id: row.id, category: row.category, name: row.name, description: row.description,
    specifications: row.specifications, imageUrls: row.image_urls, videoUrl: row.video_url,
    brochureUrl: row.brochure_url, price: row.price, currency: row.currency,
    stockQuantity: Number(row.stock_quantity), availability: Number(row.stock_quantity) > 0 ? "in_stock" : "out_of_stock", verified: row.verified, paymentEnabled: row.payment_enabled,
    workflowStatus: row.workflow_status, isPublished: row.is_published,
    createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString() };
}


const InternalReservationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reserve"),
    productId: z.string().uuid(),
    customerId: z.string().uuid(),
    orderReference: z.string().trim().min(8).max(128),
    idempotencyKey: z.string().trim().min(8).max(128),
    quantity: z.number().int().min(1).max(1000000),
  }).strict(),
  z.object({
    action: z.enum(["commit", "release"]),
    reservationReference: z.string().uuid(),
    customerId: z.string().uuid(),
  }).strict(),
]);

function validInternalStockSecret(candidate: string | undefined): boolean {
  const expected = process.env.INTERNAL_STOCK_SERVICE_SECRET;
  if (!expected || !candidate) return false;
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(candidate, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

async function handleInternalStockReservation(
  db: CatalogueDatabase | undefined,
  req: Parameters<RequestHandler>[0],
  res: Parameters<RequestHandler>[1],
): Promise<void> {
  if (!validInternalStockSecret(req.header("x-arftech-stock-service-secret"))) {
    res.status(401).json({ error: "service_authentication_required" });
    return;
  }
  if (!db) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
  const parsed = InternalReservationSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "invalid_stock_reservation_request" }); return; }
  try {
    const result = await db.transaction(async tx => {
      const input = parsed.data;
      if (input.action === "reserve") {
        const existing = await tx.query<{
          id: string; product_id: string; quantity: number; order_reference: string;
          status: string; unit_price: string; expires_at: Date | string;
        }>(
          `SELECT id,product_id,quantity,order_reference,status,unit_price::text AS unit_price,expires_at
           FROM catalogue_stock_reservations
           WHERE customer_id=$1::uuid AND checkout_idempotency_key=$2
           FOR UPDATE`,
          [input.customerId, input.idempotencyKey],
        );
        const prior = existing.rows[0];
        if (prior) {
          if (prior.product_id !== input.productId || Number(prior.quantity) !== input.quantity ||
              prior.order_reference !== input.orderReference) throw new Error("idempotency_conflict");
          return { reservationReference: prior.id, status: prior.status, unitPrice: prior.unit_price,
            expiresAt: new Date(prior.expires_at).toISOString(), reused: true };
        }
        const product = await tx.query<{
          id: string; organisation_id: string; stock_quantity: number; price: string;
        }>(
          `SELECT p.id,p.organisation_id,p.stock_quantity,p.price::text AS price
           FROM catalogue_products p
           JOIN organisations o ON o.id=p.organisation_id AND o.status='active'
           WHERE p.id=$1::uuid AND o.slug='arftech-limited'
             AND p.workflow_status='approved' AND p.is_published=true AND p.verified=true
             AND p.price IS NOT NULL AND p.price > 0 AND p.payment_enabled=true
           FOR UPDATE OF p`,
          [input.productId],
        );
        const row = product.rows[0];
        if (!row) throw new Error("product_not_available");
        if (Number(row.stock_quantity) < input.quantity) throw new Error("insufficient_stock");
        const changed = await tx.query<{ stock_quantity: number }>(
          `UPDATE catalogue_products
           SET stock_quantity=stock_quantity-$2::integer,
               availability=CASE WHEN stock_quantity-$2::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
               updated_at=now()
           WHERE id=$1::uuid AND organisation_id=$3::uuid AND stock_quantity >= $2::integer
           RETURNING stock_quantity`,
          [input.productId, input.quantity, row.organisation_id],
        );
        if (!changed.rows[0]) throw new Error("insufficient_stock");
        const saved = await tx.query<{ id: string; expires_at: Date | string }>(
          `INSERT INTO catalogue_stock_reservations
           (id,organisation_id,product_id,customer_id,order_reference,checkout_idempotency_key,
            quantity,unit_price,currency,status,expires_at)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7::integer,$8::numeric,'NGN','reserved',now()+interval '20 minutes')
           RETURNING id,expires_at`,
          [randomUUID(), row.organisation_id, input.productId, input.customerId,
            input.orderReference, input.idempotencyKey, input.quantity, row.price],
        );
        const reservation = saved.rows[0];
        if (!reservation) throw new Error("reservation_persistence_failed");
        return { reservationReference: reservation.id, status: "reserved", unitPrice: row.price,
          expiresAt: new Date(reservation.expires_at).toISOString(), reused: false };
      }

      const locked = await tx.query<{
        id: string; product_id: string; organisation_id: string; quantity: number; status: string; expires_at: Date | string;
      }>(
        `SELECT id,product_id,organisation_id,quantity,status,expires_at
         FROM catalogue_stock_reservations
         WHERE id=$1::uuid AND customer_id=$2::uuid
         FOR UPDATE`,
        [input.reservationReference, input.customerId],
      );
      const reservation = locked.rows[0];
      if (!reservation) throw new Error("reservation_not_found");
      if (input.action === "commit") {
        if (reservation.status === "committed") return { reservationReference: reservation.id, status: "committed", reused: true };
        if (reservation.status !== "reserved") throw new Error("reservation_not_active");
        if (new Date(reservation.expires_at).getTime() <= Date.now()) {
          const restored = await tx.query<{ id: string }>(
            `UPDATE catalogue_products
             SET stock_quantity=stock_quantity+$2::integer,
                 availability=CASE WHEN stock_quantity+$2::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
                 updated_at=now()
             WHERE id=$1::uuid AND organisation_id=$3::uuid
            RETURNING id`,
            [reservation.product_id, reservation.quantity, reservation.organisation_id],
           );
          if (!restored.rows[0]) throw new Error("reservation_product_missing");
          await tx.query(
            `UPDATE catalogue_stock_reservations SET status='expired',released_at=now(),updated_at=now()
             WHERE id=$1::uuid AND status='reserved'`, [reservation.id],
          );
          return { reservationReference: reservation.id, status: "expired", reused: false };
        }
        await tx.query(
          `UPDATE catalogue_stock_reservations SET status='committed',committed_at=now(),updated_at=now()
           WHERE id=$1::uuid AND status='reserved'`, [reservation.id],
        );
        return { reservationReference: reservation.id, status: "committed", reused: false };
      }
      if (reservation.status === "released" || reservation.status === "expired") {
        return { reservationReference: reservation.id, status: reservation.status, reused: true };
      }
      if (reservation.status !== "reserved") throw new Error("reservation_not_active");
      const restored = await tx.query<{ id: string }>(
        `UPDATE catalogue_products
         SET stock_quantity=stock_quantity+$2::integer,
             availability=CASE WHEN stock_quantity+$2::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
             updated_at=now()
         WHERE id=$1::uuid AND organisation_id=$3::uuid
        RETURNING id`,
        [reservation.product_id, reservation.quantity, reservation.organisation_id],
       );
      if (!restored.rows[0]) throw new Error("reservation_product_missing");
      await tx.query(
        `UPDATE catalogue_stock_reservations SET status='released',released_at=now(),updated_at=now()
         WHERE id=$1::uuid AND status='reserved'`, [reservation.id],
      );
      return { reservationReference: reservation.id, status: "released", reused: false };
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "idempotency_conflict") { res.status(409).json({ error: message }); return; }
    if (message === "product_not_available") { res.status(404).json({ error: message }); return; }
    if (message === "insufficient_stock") { res.status(409).json({ error: message }); return; }
    if (message === "reservation_not_found") { res.status(404).json({ error: message }); return; }
    if (message === "reservation_not_active") { res.status(409).json({ error: message }); return; }
    res.status(503).json({ error: "stock_reservation_temporarily_unavailable" });
  }
}

export function createInternalStockReservationRouter(db?: CatalogueDatabase): RequestHandler {
  const router = Router();
  router.post("/internal/stock/reservations", rateLimit({
    windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false,
  }), (req, res) => {
    void handleInternalStockReservation(db, req, res);
  });
  return router;
}

export function createCatalogueRouter(db?: CatalogueDatabase): RequestHandler {
  const router = Router();
  router.get("/catalogue/products", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      const rows = await db.query<ProductRow>(
        `SELECT ${productSelect} FROM catalogue_products
         WHERE organisation_id=$1::uuid
         ORDER BY updated_at DESC LIMIT 200`, [principal.organisationId]);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ products: rows.rows.map(present) });
    } catch { res.status(503).json({ error: "catalogue_temporarily_unavailable" }); }
  });

  router.post("/catalogue/products",
    requireAnyRole(...roles),
    async (req, res) => {
      const principal = req.principal!;
      if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
      const parsed = ProductInputSchema.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: "invalid_product_input", details: parsed.error.flatten() }); return; }
      try {
        const product = await db.transaction(async tx => {
          const actor = await tx.query<{ id: string }>(
            `SELECT u.id FROM platform_users u
             JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
             JOIN organisations o ON o.id=m.organisation_id
             WHERE u.identity_subject=$2 AND u.is_active=true
               AND m.membership_status='active' AND o.status='active'
             LIMIT 1 FOR SHARE OF u,m`,
            [principal.organisationId, principal.subject]);
          const actorId = actor.rows[0]?.id;
          if (!actorId) throw new Error("active_organisation_membership_required");
          const input = parsed.data;
          const saved = await tx.query<ProductRow>(
            `INSERT INTO catalogue_products
             (id,organisation_id,category,name,description,specifications,image_urls,video_url,brochure_url,
              price,availability,stock_quantity,created_by_user_id,updated_by_user_id)
             VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6::jsonb,$7::text[],$8,$9,$10::numeric,CASE WHEN $11::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,$11::integer,$12::uuid,$12::uuid)
             RETURNING ${productSelect}`,
            [randomUUID(), principal.organisationId, input.category, input.name, input.description,
              JSON.stringify(input.specifications), input.imageUrls, input.videoUrl || null,
              input.brochureUrl || null, input.price === undefined ? null : String(input.price),
              input.stockQuantity, actorId]);
          const row = saved.rows[0];
          if (!row) throw new Error("catalogue_insert_failed");
          await tx.query(
            `INSERT INTO audit_events
             (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
             VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.product_created','catalogue_product',$4,'success',$5,$6::jsonb)`,
            [randomUUID(), principal.organisationId, actorId, row.id, randomUUID(),
              JSON.stringify({ category: input.category, imageCount: input.imageUrls.length, hasVideo: Boolean(input.videoUrl) })]);
          return present(row);
        });
        res.status(201).json({ product });
      } catch (error) {
        if (error instanceof Error && error.message === "active_organisation_membership_required") {
          res.status(403).json({ error: "active_organisation_membership_required" }); return;
        }
        res.status(503).json({ error: "product_creation_temporarily_unavailable" });
      }
    });


  router.patch("/catalogue/products/:productId", requireAnyRole(...roles), async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const parsed = ProductInputSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_product_input", details: parsed.error.flatten() }); return; }
    try {
      const product = await db.transaction(async tx => {
        const actor = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid JOIN organisations o ON o.id=m.organisation_id WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' AND o.status='active' LIMIT 1 FOR SHARE OF u,m`,
          [principal.organisationId, principal.subject]);
        const actorId = actor.rows[0]?.id;
        if (!actorId) throw new Error("active_organisation_membership_required");
        const input = parsed.data;
        const saved = await tx.query<ProductRow>(
          `UPDATE catalogue_products SET category=$3,name=$4,description=$5,specifications=$6::jsonb,image_urls=$7::text[],video_url=$8,brochure_url=$9,price=$10::numeric,availability=CASE WHEN stock_quantity > 0 THEN 'in_stock' ELSE 'out_of_stock' END,workflow_status='draft',rejection_note=NULL,verified=false,payment_enabled=false,is_published=false,published_at=NULL,approved_by_user_id=NULL,approved_at=NULL,updated_by_user_id=$11::uuid,updated_at=now() WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status <> 'archived' RETURNING ${productSelect}`,
          [productId,principal.organisationId,input.category,input.name,input.description,JSON.stringify(input.specifications),input.imageUrls,input.videoUrl||null,input.brochureUrl||null,input.price===undefined?null:String(input.price),actorId]);
        const row = saved.rows[0];
        if (!row) throw new Error("catalogue_edit_not_allowed");
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata) VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.product_updated','catalogue_product',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),principal.organisationId,actorId,row.id,randomUUID(),JSON.stringify({category:input.category,imageCount:input.imageUrls.length,hasVideo:Boolean(input.videoUrl)})]);
        return present(row);
      });
      res.setHeader("Cache-Control","no-store"); res.status(200).json({ product });
    } catch (error) {
      if (error instanceof Error && error.message === "active_organisation_membership_required") { res.status(403).json({ error: "active_organisation_membership_required" }); return; }
      if (error instanceof Error && error.message === "catalogue_edit_not_allowed") { res.status(409).json({ error: "catalogue_edit_not_allowed" }); return; }
      res.status(503).json({ error: "product_update_temporarily_unavailable" });
    }
  });
  router.patch("/catalogue/products/:productId/stock", requireAnyRole(...roles), async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    const productIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!productIdPattern.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const parsed = z.object({ stockQuantity: z.number().int().min(0).max(100000000) }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_stock_quantity" }); return; }
    try {
      const product = await db.transaction(async tx => {
        const actor = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
           JOIN organisations o ON o.id=m.organisation_id
           WHERE u.identity_subject=$2 AND u.is_active=true
             AND m.membership_status='active' AND o.status='active'
           LIMIT 1 FOR SHARE OF u,m`,
          [principal.organisationId, principal.subject]);
        const actorId = actor.rows[0]?.id;
        if (!actorId) throw new Error("active_organisation_membership_required");
        const saved = await tx.query<ProductRow>(
          `UPDATE catalogue_products
           SET stock_quantity=$3::integer,
               availability=CASE WHEN $3::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
               updated_by_user_id=$4::uuid, updated_at=now()
           WHERE id=$1::uuid AND organisation_id=$2::uuid
           RETURNING ${productSelect}`,
          [productId, principal.organisationId, parsed.data.stockQuantity, actorId]);
        const row = saved.rows[0];
        if (!row) throw new Error("catalogue_product_not_found");
        await tx.query(
          `INSERT INTO audit_events
           (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.stock_quantity_updated','catalogue_product',$4,'success',$5,$6::jsonb)`,
          [randomUUID(), principal.organisationId, actorId, row.id, randomUUID(),
            JSON.stringify({ stockQuantity: parsed.data.stockQuantity })]);
        return present(row);
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ product });
    } catch (error) {
      if (error instanceof Error && error.message === "active_organisation_membership_required") { res.status(403).json({ error: "active_organisation_membership_required" }); return; }
      if (error instanceof Error && error.message === "catalogue_product_not_found") { res.status(404).json({ error: "catalogue_product_not_found" }); return; }
      res.status(503).json({ error: "stock_quantity_update_temporarily_unavailable" });
    }
  });

  const productIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const decisionRoles = ["super_admin"] as const;

  async function transition(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1], action: "submit" | "approve" | "reject" | "publish" | "unpublish" | "archive") {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    if (!productIdPattern.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const adminAction = action !== "submit";
    if (adminAction && !principal.roles.some(role => decisionRoles.includes(role as typeof decisionRoles[number]))) {
      res.status(403).json({ error: "catalogue_admin_required" }); return;
    }
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    if (action === "reject" && note.length < 3) { res.status(400).json({ error: "rejection_note_required" }); return; }
    try {
      const product = await db.transaction(async tx => {
        const actor = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
           JOIN organisations o ON o.id=m.organisation_id
           WHERE u.identity_subject=$2 AND u.is_active=true
             AND m.membership_status='active' AND o.status='active'
             AND ($3::boolean=false OR EXISTS (
               SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='super_admin'
             ))
           LIMIT 1 FOR SHARE OF u,m`,
          [principal.organisationId, principal.subject, adminAction]);
        const actorId = actor.rows[0]?.id;
        if (!actorId) throw new Error("catalogue_permission_denied");

        let sql = "";
        let values: unknown[] = [];
        if (action === "submit") {
          sql = `UPDATE catalogue_products SET workflow_status='pending_review', rejection_note=NULL,
                   payment_enabled=false, is_published=false, updated_by_user_id=$3::uuid, updated_at=now()
                 WHERE id=$1::uuid AND organisation_id=$2::uuid
                   AND workflow_status IN ('draft','rejected') AND is_published=false
                 RETURNING ${productSelect}`;
          values = [productId, principal.organisationId, actorId];
        } else if (action === "approve") {
          sql = `UPDATE catalogue_products SET workflow_status='approved', verified=true,
                   approved_by_user_id=$3::uuid, approved_at=now(), rejection_note=NULL,
                   payment_enabled=false, is_published=false, updated_by_user_id=$3::uuid, updated_at=now()
                 WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status='pending_review'
                 RETURNING ${productSelect}`;
          values = [productId, principal.organisationId, actorId];
        } else if (action === "reject") {
          sql = `UPDATE catalogue_products SET workflow_status='rejected', verified=false,
                   approved_by_user_id=NULL, approved_at=NULL, rejection_note=$4,
                   payment_enabled=false, is_published=false, published_at=NULL,
                   updated_by_user_id=$3::uuid, updated_at=now()
                 WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status='pending_review'
                 RETURNING ${productSelect}`;
          values = [productId, principal.organisationId, actorId, note];
        } else if (action === "publish") {
          sql = `UPDATE catalogue_products SET is_published=true, published_at=now(),
                   payment_enabled=(verified AND price IS NOT NULL),
                   updated_by_user_id=$3::uuid, updated_at=now()
                 WHERE id=$1::uuid AND organisation_id=$2::uuid
                   AND workflow_status='approved' AND verified=true AND is_published=false
                 RETURNING ${productSelect}`;
          values = [productId, principal.organisationId, actorId];
        } else if (action === "unpublish") {
          sql = `UPDATE catalogue_products SET is_published=false, published_at=NULL,
                   payment_enabled=false, updated_by_user_id=$3::uuid, updated_at=now()
                 WHERE id=$1::uuid AND organisation_id=$2::uuid AND is_published=true
                 RETURNING ${productSelect}`;
          values = [productId, principal.organisationId, actorId];
        } else {
          sql = `UPDATE catalogue_products SET workflow_status='archived', verified=false,
                   payment_enabled=false, is_published=false, published_at=NULL,
                   approved_by_user_id=NULL, approved_at=NULL,
                   updated_by_user_id=$3::uuid, updated_at=now()
                 WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status <> 'archived'
                 RETURNING ${productSelect}`;
          values = [productId, principal.organisationId, actorId];
        }
        const updated = await tx.query<ProductRow>(sql, values);
        const row = updated.rows[0];
        if (!row) throw new Error("catalogue_transition_not_allowed");
        await tx.query(
          `INSERT INTO audit_events
           (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4,'catalogue_product',$5,'success',$6,$7::jsonb)`,
          [randomUUID(), principal.organisationId, actorId, `catalogue.product_${action}`, row.id, randomUUID(),
            JSON.stringify(action === "reject" ? { note } : {})]);
        return present(row);
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ product });
    } catch (error) {
      if (error instanceof Error && error.message === "catalogue_permission_denied") {
        res.status(403).json({ error: "catalogue_permission_denied" }); return;
      }
      if (error instanceof Error && error.message === "catalogue_transition_not_allowed") {
        res.status(409).json({ error: "catalogue_transition_not_allowed" }); return;
      }
      res.status(503).json({ error: "catalogue_workflow_temporarily_unavailable" });
    }
  }

  router.post("/catalogue/products/:productId/submit", requireAnyRole(...roles), (req, res) => {
    void transition(req, res, "submit");
  });
  router.post("/catalogue/products/:productId/approve", requireAnyRole(...decisionRoles), (req, res) => {
    void transition(req, res, "approve");
  });
  router.post("/catalogue/products/:productId/reject", requireAnyRole(...decisionRoles), (req, res) => {
    void transition(req, res, "reject");
  });
  router.post("/catalogue/products/:productId/publish", requireAnyRole(...decisionRoles), (req, res) => {
    void transition(req, res, "publish");
  });
  router.post("/catalogue/products/:productId/unpublish", requireAnyRole(...decisionRoles), (req, res) => {
    void transition(req, res, "unpublish");
  });
  router.post("/catalogue/products/:productId/archive", requireAnyRole(...decisionRoles), (req, res) => {
    void transition(req, res, "archive");
  });

  return router;
}


export function createPublicCatalogueRouter(db?: CatalogueDatabase, organisationSlug = process.env.PUBLIC_CATALOGUE_ORGANISATION_SLUG || "arftech-limited", enquiryNotifier?: PublicEnquiryNotifier): RequestHandler {
  const router = Router();
  router.get("/catalogue/products", async (_req, res) => {
    if (!db) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      const rows = await db.query<ProductRow>(
        `SELECT p.id,p.category,p.name,p.description,p.specifications,p.image_urls,p.video_url,p.brochure_url,
                p.price::text AS price,p.currency,p.availability,p.stock_quantity,p.verified,p.payment_enabled,
                p.workflow_status,p.is_published,p.created_at,p.updated_at
         FROM catalogue_products p
         JOIN organisations o ON o.id=p.organisation_id
         WHERE o.slug=$1 AND o.status='active'
           AND p.workflow_status='approved' AND p.is_published=true AND p.verified=true
         ORDER BY p.category,p.published_at DESC,p.name ASC
         LIMIT 100`,
        [organisationSlug]);
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.status(200).json({ products: rows.rows.map(present) });
    } catch {
      res.status(503).json({ error: "public_catalogue_temporarily_unavailable" });
    }
  });

  const publicEnquiryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 5,
    standardHeaders: "draft-8", legacyHeaders: false,
    message: { error: "too_many_enquiries", message: "Please wait before submitting another enquiry." },
  });
  const PublicEnquirySchema = z.object({
    contactName: z.string().trim().min(2).max(120),
    contactEmail: z.string().trim().email().max(254).optional().or(z.literal("")),
    contactPhone: z.string().trim().min(7).max(30).optional().or(z.literal("")),
    productId: z.string().uuid().optional(),
    productName: z.string().trim().min(2).max(180),
    message: z.string().trim().max(2000).optional().default(""),
    urgency: z.enum(["urgent", "normal"]).default("normal"),
    purpose: z.enum(["booking", "discussion", "demo", "advice"]).default("discussion"),
    website: z.string().max(500).optional().default(""),
  }).refine(value => Boolean(value.contactEmail || value.contactPhone), {
    message: "Provide an email address or phone number.",
    path: ["contactPhone"],
  });

  router.post("/catalogue/enquiries", publicEnquiryLimiter, async (req, res) => {
    if (!db) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const parsed = PublicEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_enquiry_input", details: parsed.error.flatten() });
      return;
    }
    const input = parsed.data;
    // Honeypot submissions receive a neutral acknowledgement and are not stored.
    if (input.website) { res.status(202).json({ accepted: true }); return; }
    try {
      const organisation = await db.query<{ id: string }>(
        "SELECT id FROM organisations WHERE slug=$1 AND status='active' LIMIT 1",
        [organisationSlug],
      );
      const organisationId = organisation.rows[0]?.id;
      if (!organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }

      let productCategory: string | undefined;
      if (input.productId) {
        const product = await db.query<{ id: string; category: string }>(
          `SELECT id, category FROM catalogue_products
           WHERE id=$1::uuid AND organisation_id=$2::uuid
             AND workflow_status='approved' AND is_published=true LIMIT 1`,
          [input.productId, organisationId],
        );
        if (!product.rows[0]) { res.status(404).json({ error: "product_not_available" }); return; }
        productCategory = product.rows[0].category;
      }

      const referenceCode = `WEB-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
      const subject = `Product enquiry: ${input.productName}`;
      const enquiryId = randomUUID();
      await db.query(
        `INSERT INTO enquiries
         (id,organisation_id,reference_code,contact_name,contact_email,contact_phone,
          subject,source,urgency,purpose,catalogue_product_id,customer_message)
         VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,'website_product_catalogue',$8,$9,$10::uuid,$11)`,
        [enquiryId, organisationId, referenceCode, input.contactName,
          input.contactEmail || null, input.contactPhone || null, subject,
          input.urgency, input.purpose, input.productId || null, input.message],
      );
      let emailDelivery = { customerAcknowledgementSent: false, staffNotificationSent: false };
      if (enquiryNotifier) {
        try {
          emailDelivery = await enquiryNotifier.notify({
            referenceCode, contactName: input.contactName, contactEmail: input.contactEmail || "",
            contactPhone: input.contactPhone || "", productName: input.productName,
            category: productCategory, message: input.message, urgency: input.urgency, purpose: input.purpose,
          });
        } catch { /* The enquiry is already recorded; email failure must not lose it. */ }
      }
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ accepted: true, referenceCode, emailDelivery });
    } catch {
      res.status(503).json({ error: "enquiry_submission_temporarily_unavailable" });
    }
  });
  return router;
}
