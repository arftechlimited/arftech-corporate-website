import { randomUUID, timingSafeEqual } from "node:crypto";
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
  workflow_status: string; is_published: boolean; reserved_quantity?: number; created_at: Date | string; updated_at: Date | string;
}
const productSelect = `id,category,name,description,specifications,image_urls,video_url,brochure_url,
  price::text AS price,currency,availability,stock_quantity,verified,payment_enabled,workflow_status,is_published,created_at,updated_at`;
function present(row: ProductRow) {
  return { id: row.id, category: row.category, name: row.name, description: row.description,
    specifications: row.specifications, imageUrls: row.image_urls, videoUrl: row.video_url,
    brochureUrl: row.brochure_url, price: row.price, currency: row.currency,
    stockQuantity: Number(row.stock_quantity), availability: Number(row.stock_quantity) > 0 ? "in_stock" : "out_of_stock", verified: row.verified, paymentEnabled: row.payment_enabled,
    workflowStatus: row.workflow_status, isPublished: row.is_published,
    createdAt: new Date(String(row.created_at)).toISOString(), updatedAt: new Date(String(row.updated_at)).toISOString() };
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
        const lockedProduct = await tx.query<{ id: string }>(
          `SELECT id FROM catalogue_products
           WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE`,
          [productId, principal.organisationId]);
        if (!lockedProduct.rows[0]) throw new Error("catalogue_product_not_found");
        const reserved = await tx.query<{ quantity: number }>(
          `SELECT COALESCE(SUM(quantity),0)::integer AS quantity
           FROM store_inventory_reservations
           WHERE organisation_id=$1::uuid AND product_id=$2::uuid
             AND status='reserved' AND expires_at > now()`,
          [principal.organisationId, productId]);
        if (parsed.data.stockQuantity < Number(reserved.rows[0]?.quantity || 0)) {
          throw new Error("stock_below_active_reservations");
        }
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
      if (error instanceof Error && error.message === "stock_below_active_reservations") { res.status(409).json({ error: "stock_below_active_reservations" }); return; }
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

  const ProductLocationSchema = z.object({
    state: z.string().trim().min(2).max(100),
    city: z.string().trim().min(1).max(100),
    stockLocation: z.string().trim().min(2).max(180),
    dispatchPoint: z.string().trim().min(2).max(180),
    unitPrice: z.union([z.number().positive().finite(), z.string().regex(/^\d{1,12}(\.\d{1,2})?$/)]),
    stockQuantity: z.number().int().min(0).max(100000000).default(0),
    isActive: z.boolean().default(true),
  });

  router.get("/catalogue/products/:productId/locations", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    if (!productIdPattern.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      const rows = await db.query(
        `SELECT l.id,l.state,l.city,l.stock_location,l.dispatch_point,l.unit_price::text AS unit_price,
                l.stock_quantity,l.is_active,l.created_at,l.updated_at
         FROM catalogue_product_locations l
         JOIN catalogue_products p ON p.id=l.product_id
         WHERE l.product_id=$1::uuid AND p.organisation_id=$2::uuid
         ORDER BY l.state,l.city,l.stock_location`,
        [productId, principal.organisationId]);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ locations: rows.rows.map((row: any) => ({
        id: row.id, state: row.state, city: row.city, stockLocation: row.stock_location,
        dispatchPoint: row.dispatch_point, unitPrice: row.unit_price,
        stockQuantity: Number(row.stock_quantity), isActive: row.is_active,
        createdAt: new Date(String(row.created_at)).toISOString(), updatedAt: new Date(String(row.updated_at)).toISOString(),
      })) });
    } catch {
      res.status(503).json({ error: "product_locations_temporarily_unavailable" });
    }
  });

  router.post("/catalogue/products/:productId/locations", requireAnyRole(...roles), async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    if (!productIdPattern.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const parsed = ProductLocationSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_product_location", details: parsed.error.flatten() }); return; }
    try {
      const location = await db.transaction(async tx => {
        const product = await tx.query<{ id: string }>(
          `SELECT id FROM catalogue_products
           WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status <> 'archived'
           FOR UPDATE`,
          [productId, principal.organisationId]);
        if (!product.rows[0]) throw new Error("catalogue_product_not_found");
        const input = parsed.data;
        const saved = await tx.query(
          `INSERT INTO catalogue_product_locations
           (id,product_id,state,city,stock_location,dispatch_point,unit_price,stock_quantity,is_active)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7::numeric,$8::integer,$9)
           RETURNING id,state,city,stock_location,dispatch_point,unit_price::text AS unit_price,
                     stock_quantity,is_active,created_at,updated_at`,
          [randomUUID(), productId, input.state, input.city, input.stockLocation, input.dispatchPoint,
            String(input.unitPrice), input.stockQuantity, input.isActive]);
        const row = saved.rows[0];
        if (!row) throw new Error("product_location_insert_failed");
        return {
          id: row.id, state: row.state, city: row.city, stockLocation: row.stock_location,
          dispatchPoint: row.dispatch_point, unitPrice: row.unit_price,
          stockQuantity: Number(row.stock_quantity), isActive: row.is_active,
          createdAt: new Date(String(row.created_at)).toISOString(), updatedAt: new Date(String(row.updated_at)).toISOString(),
        };
      });
      res.status(201).json({ location });
    } catch (error) {
      if (error instanceof Error && error.message === "catalogue_product_not_found") {
        res.status(404).json({ error: "catalogue_product_not_found" }); return;
      }
      res.status(503).json({ error: "product_location_create_temporarily_unavailable" });
    }
  });

  router.patch("/catalogue/products/:productId/locations/:locationId", requireAnyRole(...roles), async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    const locationId = typeof req.params.locationId === "string" ? req.params.locationId : "";
    if (!productIdPattern.test(productId) || !productIdPattern.test(locationId)) {
      res.status(400).json({ error: "invalid_product_or_location_id" }); return;
    }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const parsed = ProductLocationSchema.partial().safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      res.status(400).json({ error: "invalid_product_location_update", details: parsed.success ? undefined : parsed.error.flatten() }); return;
    }
    try {
      const location = await db.transaction(async tx => {
        const found = await tx.query<{ id: string }>(
          `SELECT l.id
           FROM catalogue_product_locations l
           JOIN catalogue_products p ON p.id=l.product_id
           WHERE l.id=$1::uuid AND l.product_id=$2::uuid
             AND p.organisation_id=$3::uuid
           FOR UPDATE OF l`,
          [locationId, productId, principal.organisationId]);
        if (!found.rows[0]) throw new Error("product_location_not_found");
        const input = parsed.data;
        if (input.stockQuantity !== undefined) {
          const active = await tx.query<{ count: string }>(
            `SELECT count(*)::text AS count
             FROM catalogue_checkout_stock_reservations
             WHERE location_id=$1::uuid AND status='reserved' AND expires_at>now()`,
            [locationId]);
          if (Number(active.rows[0]?.count || 0) > 0) throw new Error("location_has_active_reservations");
        }
        const saved = await tx.query(
          `UPDATE catalogue_product_locations SET
             state=COALESCE($3,state), city=COALESCE($4,city),
             stock_location=COALESCE($5,stock_location),
             dispatch_point=COALESCE($6,dispatch_point),
             unit_price=COALESCE($7::numeric,unit_price),
             stock_quantity=COALESCE($8::integer,stock_quantity),
             is_active=COALESCE($9::boolean,is_active), updated_at=now()
           WHERE id=$1::uuid AND product_id=$2::uuid
           RETURNING id,state,city,stock_location,dispatch_point,unit_price::text AS unit_price,
                     stock_quantity,is_active,created_at,updated_at`,
          [locationId, productId, input.state ?? null, input.city ?? null,
            input.stockLocation ?? null, input.dispatchPoint ?? null,
            input.unitPrice === undefined ? null : String(input.unitPrice),
            input.stockQuantity ?? null, input.isActive ?? null]);
        const row = saved.rows[0];
        if (!row) throw new Error("product_location_not_found");
        return {
          id: row.id, state: row.state, city: row.city, stockLocation: row.stock_location,
          dispatchPoint: row.dispatch_point, unitPrice: row.unit_price,
          stockQuantity: Number(row.stock_quantity), isActive: row.is_active,
          createdAt: new Date(String(row.created_at)).toISOString(), updatedAt: new Date(String(row.updated_at)).toISOString(),
        };
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ location });
    } catch (error) {
      if (error instanceof Error && error.message === "product_location_not_found") {
        res.status(404).json({ error: "product_location_not_found" }); return;
      }
      if (error instanceof Error && error.message === "location_has_active_reservations") {
        res.status(409).json({ error: "location_has_active_reservations" }); return;
      }
      res.status(503).json({ error: "product_location_update_temporarily_unavailable" });
    }
  });

  return router;
}


export function createPublicCatalogueRouter(db?: CatalogueDatabase, organisationSlug = process.env.PUBLIC_CATALOGUE_ORGANISATION_SLUG || "arftech-limited", enquiryNotifier?: PublicEnquiryNotifier): RequestHandler {
  const router = Router();

  // Private service-to-service inventory contract. This route is mounted under /public
  // for compatibility with the existing public catalogue router, but is never public
  // without the independently configured high-entropy bearer secret.
  const ReservationSchema = z.object({
    action: z.enum(["reserve", "consume", "release"]),
    orderId: z.string().uuid(),
    items: z.array(z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().min(1).max(100000),
    })).min(1).max(20).superRefine((items, context) => {
      const ids = items.map(item => item.productId.toLowerCase());
      if (new Set(ids).size !== ids.length) context.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate product IDs are not allowed." });
    }),
    ttlSeconds: z.number().int().min(60).max(1800).optional(),
  });

  router.post("/catalogue/reservations", async (req, res) => {
    const expected = process.env.STORE_INVENTORY_RESERVATION_TOKEN || "";
    const supplied = (req.header("authorization") || "").replace(/^Bearer\s+/i, "");
    const expectedBytes = Buffer.from(expected);
    const suppliedBytes = Buffer.from(supplied);
    if (expectedBytes.length < 32 || expectedBytes.length !== suppliedBytes.length ||
        !timingSafeEqual(expectedBytes, suppliedBytes)) {
      res.status(401).json({ error: "service_unauthorized" }); return;
    }
    if (!db) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    const parsed = ReservationSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_reservation_request" }); return; }
    try {
      const organisation = await db.query<{ id: string }>(
        "SELECT id FROM organisations WHERE slug=$1 AND status='active' LIMIT 1",
        [organisationSlug]);
      const organisationId = organisation.rows[0]?.id;
      if (!organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
      const input = parsed.data;
      const items = [...input.items].sort((a,b) => a.productId.localeCompare(b.productId));
      const result = await db.transaction(async tx => {
        const rows: Array<{ productId: string; quantity: number; status: string; expiresAt: string }> = [];
        for (const item of items) {
          const product = await tx.query<{ id: string; stock_quantity: number; workflow_status: string; verified: boolean; is_published: boolean; payment_enabled: boolean }>(
            `SELECT id,stock_quantity,workflow_status,verified,is_published,payment_enabled
             FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE`,
            [item.productId, organisationId]);
          const productRow = product.rows[0];
          if (!productRow || productRow.workflow_status !== "approved" ||
              productRow.verified !== true || productRow.is_published !== true ||
              productRow.payment_enabled !== true) throw new Error("product_not_payable");
          const prior = await tx.query<{ quantity: number; status: string; expires_at: Date | string }>(
            `SELECT quantity,status,expires_at FROM store_inventory_reservations
             WHERE order_id=$1::uuid AND product_id=$2::uuid FOR UPDATE`,
            [input.orderId, item.productId]);
          if (prior.rows[0]) {
            const existing = prior.rows[0];
            if (Number(existing.quantity) !== item.quantity) throw new Error("reservation_quantity_conflict");
            if (input.action === "reserve" &&
                (existing.status !== "reserved" || new Date(existing.expires_at).getTime() <= Date.now())) {
              throw new Error("reservation_not_reusable");
            }
            if (input.action === "consume" && existing.status !== "reserved") throw new Error("reservation_not_active");
            rows.push({ productId: item.productId, quantity: Number(existing.quantity), status: existing.status, expiresAt: new Date(existing.expires_at).toISOString() });
            continue;
          }
          if (input.action !== "reserve") throw new Error("reservation_not_found");
          const active = await tx.query<{ quantity: number }>(
            `SELECT COALESCE(SUM(quantity),0)::integer AS quantity
             FROM store_inventory_reservations
             WHERE organisation_id=$1::uuid AND product_id=$2::uuid
               AND status='reserved' AND expires_at > now()`,
            [organisationId, item.productId]);
          if (Number(productRow.stock_quantity) - Number(active.rows[0]?.quantity || 0) < item.quantity) {
            throw new Error("insufficient_available_stock");
          }
          const expiresAt = new Date(Date.now() + (input.ttlSeconds || 900) * 1000);
          const reservationId = randomUUID();
          await tx.query(
            `INSERT INTO store_inventory_reservations
             (id,organisation_id,order_id,product_id,quantity,status,expires_at)
             VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,'reserved',$6::timestamptz)`,
            [reservationId, organisationId, input.orderId, item.productId, item.quantity, expiresAt.toISOString()]);
          await tx.query(
            `INSERT INTO store_inventory_reservation_events
             (id,reservation_id,organisation_id,order_id,product_id,action,quantity)
             VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'reserved',$6)`,
            [randomUUID(), reservationId, organisationId, input.orderId, item.productId, item.quantity]);
          rows.push({ productId: item.productId, quantity: item.quantity, status: "reserved", expiresAt: expiresAt.toISOString() });
        }

        if (input.action === "consume") {
          const alreadyConsumed = rows.every(row => row.status === "consumed");
          if (alreadyConsumed) return { status: "consumed", reservations: rows, replayed: true };
          if (rows.some(row => row.status !== "reserved" || new Date(row.expiresAt).getTime() <= Date.now())) {
            throw new Error("reservation_expired_or_inactive");
          }
          for (const item of items) {
            const updated = await tx.query<{ stock_quantity: number }>(
              `UPDATE catalogue_products
               SET stock_quantity=stock_quantity-$3::integer,
                   availability=CASE WHEN stock_quantity-$3::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
                   updated_at=now()
               WHERE id=$1::uuid AND organisation_id=$2::uuid AND stock_quantity >= $3::integer
               RETURNING stock_quantity`,
              [item.productId, organisationId, item.quantity]);
            if (!updated.rows[0]) throw new Error("stock_changed_before_consumption");
            await tx.query(
              `UPDATE store_inventory_reservations SET status='consumed',updated_at=now()
               WHERE order_id=$1::uuid AND product_id=$2::uuid AND status='reserved'`,
              [input.orderId, item.productId]);
            const reservation = await tx.query<{ id: string }>(
              "SELECT id FROM store_inventory_reservations WHERE order_id=$1::uuid AND product_id=$2::uuid",
              [input.orderId, item.productId]);
            await tx.query(
              `INSERT INTO store_inventory_reservation_events
               (id,reservation_id,organisation_id,order_id,product_id,action,quantity)
               VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'consumed',$6)`,
              [randomUUID(), reservation.rows[0]!.id, organisationId, input.orderId, item.productId, item.quantity]);
          }
          return { status: "consumed", reservations: rows.map(row => ({ ...row, status: "consumed" })), replayed: false };
        }

        if (input.action === "release") {
          if (rows.some(row => row.status === "consumed")) throw new Error("reservation_already_consumed");
          for (const item of items) {
            const changed = await tx.query<{ id: string; quantity: number }>(
              `UPDATE store_inventory_reservations SET status='released',updated_at=now()
               WHERE order_id=$1::uuid AND product_id=$2::uuid AND status='reserved'
               RETURNING id,quantity`,
              [input.orderId, item.productId]);
            if (changed.rows[0]) {
              await tx.query(
                `INSERT INTO store_inventory_reservation_events
                 (id,reservation_id,organisation_id,order_id,product_id,action,quantity)
                 VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'released',$6)`,
                [randomUUID(), changed.rows[0].id, organisationId, input.orderId, item.productId, changed.rows[0].quantity]);
            }
          }
          return { status: "released", reservations: rows.map(row => ({ ...row, status: "released" })), replayed: rows.every(row => row.status === "released") };
        }
        return { status: "reserved", reservations: rows, replayed: rows.every(row => row.status === "reserved") };
      });
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(result);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const status = code === "reservation_not_found" ? 404 :
        ["product_not_payable","reservation_quantity_conflict","reservation_not_reusable","reservation_not_active","reservation_expired_or_inactive","reservation_already_consumed","stock_changed_before_consumption","insufficient_available_stock"].includes(code) ? 409 : 503;
      res.status(status).json({ error: status === 503 ? "inventory_reservation_unavailable" : code });
    }
  });
  router.get("/catalogue/products", async (_req, res) => {
    if (!db) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      const rows = await db.query<ProductRow>(
        `SELECT p.id,p.category,p.name,p.description,p.specifications,p.image_urls,p.video_url,p.brochure_url,
                p.price::text AS price,p.currency,p.availability,p.stock_quantity,
                COALESCE(reservations.reserved_quantity,0)::integer AS reserved_quantity,
                p.verified,p.payment_enabled,p.workflow_status,p.is_published,p.created_at,p.updated_at
         FROM catalogue_products p
         JOIN organisations o ON o.id=p.organisation_id
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(r.quantity),0)::integer AS reserved_quantity
           FROM store_inventory_reservations r
           WHERE r.organisation_id=p.organisation_id AND r.product_id=p.id
             AND r.status='reserved' AND r.expires_at > now()
         ) reservations ON true
         WHERE o.slug=$1 AND o.status='active'
           AND p.workflow_status='approved' AND p.is_published=true AND p.verified=true
         ORDER BY p.category,p.published_at DESC,p.name ASC
         LIMIT 100`,
        [organisationSlug]);
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.status(200).json({ products: rows.rows.map(row => {
        const availableStock = Math.max(0, Number(row.stock_quantity) - Number(row.reserved_quantity || 0));
        return present({ ...row, stock_quantity: availableStock });
      }) });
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
