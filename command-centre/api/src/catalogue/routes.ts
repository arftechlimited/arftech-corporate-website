import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";
import { requireAnyRole, requireAuthenticated } from "../security/authorization.js";
import type { ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { PublicEnquiryNotifier } from "./public-enquiry-notifier.js";
import { enqueueCustomerProductNotification } from "./product-notification-outbox.js";

interface CatalogueDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: ApprovalTransaction) => Promise<T>): Promise<T>;
}
const roles = ["super_admin", "executive", "division_lead", "project_manager", "staff"] as const;
const decisionRoles = ["super_admin"] as const;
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
  supplierMinimumOrder: z.number().int().min(1).max(100000000).default(1),
  customerMinimumOrder: z.number().int().min(1).max(100000000).default(1),
  customerMaximumOrder: z.number().int().min(1).max(100000000).optional().nullable(),
}).passthrough().refine(value => value.customerMaximumOrder == null || value.customerMaximumOrder >= value.customerMinimumOrder, {
  message: "Maximum order must be at least the minimum order.", path: ["customerMaximumOrder"],
});
export const ProductInputSchema = z.object({
  category: z.enum(categories),
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().min(10).max(4000).refine(value => wordCount(value) <= 150, "Short description must not exceed 150 words."),
  specifications: SpecificationsSchema.default({ supplierMinimumOrder: 1, customerMinimumOrder: 1 }),
  imageUrls: z.array(httpsUrl).max(3).default([]),
  videoUrl: httpsUrl.optional().or(z.literal("")),
  brochureUrl: httpsUrl.optional().or(z.literal("")),
  originState: z.string().trim().max(100).optional().or(z.literal("")),
  sellerType: z.enum(["arftech_direct", "b2b_partner"]).default("arftech_direct"),
  supplierBusinessName: z.string().trim().max(180).optional().or(z.literal("")),
  price: z.union([z.number().positive().finite(), z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).refine(value => Number(value) > 0, "Price must be greater than zero.")]).optional(),
  stockQuantity: z.number().int().min(0).max(100000000).default(0),
}).refine(value => value.sellerType !== "b2b_partner" || Boolean(value.supplierBusinessName?.trim()), {
  message: "Enter the approved B2B supplier or business name.", path: ["supplierBusinessName"],
});
type ProductInput = z.infer<typeof ProductInputSchema>;

interface ProductRow {
  id: string; category: string; name: string; description: string;
  specifications: Record<string, unknown>; image_urls: string[];
  video_url: string | null; brochure_url: string | null; price: string | null;
  currency: string; availability: string; stock_quantity: number; verified: boolean; payment_enabled: boolean;
  workflow_status: string; is_published: boolean;
  customer_minimum_order: number; customer_maximum_order: number | null;
  minimum_selling_price: string | null; quantity_pricing_enabled: boolean;
  pricing_tiers: Array<{minimumQuantity:number;maximumQuantity:number|null;unitPrice:string}> | null;
  dispatch_locations: Array<{state:string;city:string;stockLocation:string;dispatchPoint:string;stockQuantity:number}> | null;
  created_at: Date | string; updated_at: Date | string;
}
const productSelect = `id,category,name,description,specifications,image_urls,video_url,brochure_url,
  price::text AS price,currency,availability,stock_quantity,verified,payment_enabled,workflow_status,is_published,
  customer_minimum_order,customer_maximum_order,minimum_selling_price::text AS minimum_selling_price,
  quantity_pricing_enabled,
  COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'minimumQuantity',t.minimum_quantity,'maximumQuantity',t.maximum_quantity,
    'unitPrice',t.unit_price::text) ORDER BY t.minimum_quantity)
    FROM catalogue_product_price_tiers t
    WHERE t.product_id=catalogue_products.id AND t.is_active=true),'[]'::jsonb) AS pricing_tiers,
  created_at,updated_at`;
function present(row: ProductRow) {
  const specifications = row.specifications && typeof row.specifications === "object" ? row.specifications : {};
  return { id: row.id, category: row.category, name: row.name, description: row.description,
    specifications, originState: typeof specifications.originState === "string" ? specifications.originState : null,
    sellerType: specifications.sellerType === "b2b_partner" ? "b2b_partner" : "arftech_direct",
    supplierBusinessName: typeof specifications.supplierBusinessName === "string" ? specifications.supplierBusinessName : null,
    imageUrls: row.image_urls, videoUrl: row.video_url,
    brochureUrl: row.brochure_url, price: row.price, currency: row.currency,
    stockQuantity: Number(row.stock_quantity), availability: Number(row.stock_quantity) > 0 ? "in_stock" : "out_of_stock",
    customerMinimumOrder: Number(row.customer_minimum_order || 1),
    customerMaximumOrder: row.customer_maximum_order == null ? null : Number(row.customer_maximum_order),
    minimumSellingPrice: row.minimum_selling_price,
    quantityPricingEnabled: row.quantity_pricing_enabled === true,
    pricingTiers: Array.isArray(row.pricing_tiers) ? row.pricing_tiers : [],
    dispatchLocations: Array.isArray(row.dispatch_locations) ? row.dispatch_locations : [],
    verified: row.verified, paymentEnabled: row.payment_enabled,
    workflowStatus: row.workflow_status, isPublished: row.is_published,
    createdAt: new Date(String(row.created_at)).toISOString(), updatedAt: new Date(String(row.updated_at)).toISOString() };
}

export function createCatalogueRouter(db?: CatalogueDatabase, enquiryNotifier?: PublicEnquiryNotifier): RequestHandler {
  const router = Router();

  // Super-admin-only, non-sending Resend connectivity diagnostic. No enquiry records are read or changed.
  router.post("/catalogue/email/connectivity-check", requireAnyRole("super_admin"), async (req, res) => {
    const principal = req.principal!;
    if (!db || !principal.organisationId || !enquiryNotifier?.checkConnectivity) {
      res.status(503).json({ error: "email_connectivity_check_unavailable" }); return;
    }
    try {
      const actor = await db.query<{ id: string }>(
        `SELECT u.id FROM platform_users u
         JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
         JOIN organisations o ON o.id=m.organisation_id
         JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin'
         WHERE u.identity_subject=$2 AND u.is_active=true
           AND m.membership_status='active' AND o.status='active'
         LIMIT 1`,
        [principal.organisationId, principal.subject],
      );
      if (!actor.rows[0]) { res.status(403).json({ error: "super_admin_membership_required" }); return; }
      const diagnostic = await enquiryNotifier.checkConnectivity();
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(diagnostic);
    } catch {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ reachable: false, status: "diagnostic_error" });
    }
  });

  // One-off recovery for three explicitly approved website enquiries.
  // Private, super-admin-only, tenant-scoped, and restricted to this fixed reference allowlist.
  router.post("/catalogue/enquiries/:referenceCode/notifications/retry",
    requireAnyRole("super_admin"),
    async (req, res) => {
      const principal = req.principal!;
      const referenceCode = typeof req.params.referenceCode === "string" ? req.params.referenceCode : "";
      const approvedReferences = new Set(["WEB-8D3AE68D05", "WEB-C7F0FA61E2", "WEB-3F6E7FA3AB"]);
      if (!approvedReferences.has(referenceCode)) { res.status(404).json({ error: "approved_enquiry_not_found" }); return; }
      const selectionSchema = z.object({
        customerAcknowledgement: z.boolean().optional(),
        staffNotification: z.boolean().optional(),
      }).refine(value => value.customerAcknowledgement === true || value.staffNotification === true);
      const parsed = selectionSchema.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: "select_notification_channel" }); return; }
      if (!db || !principal.organisationId || !enquiryNotifier) {
        res.status(503).json({ error: "enquiry_notification_retry_unavailable" }); return;
      }
      try {
        const result = await db.transaction(async tx => {
          // Serialize retries for this tenant and approved enquiry across concurrent requests.
          await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${principal.organisationId}:${referenceCode}:notification-retry`]);
          const actor = await tx.query<{ id: string }>(
            `SELECT u.id FROM platform_users u
             JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
             JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin'
             WHERE u.identity_subject=$2 AND u.is_active=true
               AND m.membership_status='active'
             LIMIT 1`,
            [principal.organisationId, principal.subject],
          );
          const actorId = actor.rows[0]?.id;
          if (!actorId) return { status: 403 as const, error: "super_admin_membership_required" };

          const found = await tx.query<{
            reference_code: string; contact_name: string; contact_email: string | null;
            contact_phone: string | null; subject: string; customer_message: string | null;
            urgency: "urgent" | "normal"; purpose: "booking" | "discussion" | "demo" | "advice";
            category: string | null;
          }>(
            `SELECT e.reference_code,e.contact_name,e.contact_email,e.contact_phone,e.subject,
                    e.customer_message,e.urgency,e.purpose,p.category
             FROM enquiries e
             LEFT JOIN catalogue_products p ON p.id=e.catalogue_product_id
             WHERE e.reference_code=$2
               AND e.organisation_id=$1::uuid
               AND e.source='website_product_catalogue'
             LIMIT 1`,
            [principal.organisationId, referenceCode],
          );
          const row = found.rows[0];
          if (!row) return { status: 404 as const, error: "approved_enquiry_not_found" };

          const requested = [
            ...(parsed.data.customerAcknowledgement ? ["customer_acknowledgement"] : []),
            ...(parsed.data.staffNotification ? ["staff_notification"] : []),
          ];
          for (const kind of requested) {
            const prior = await tx.query<{ id: string }>(
              `SELECT id FROM audit_events
               WHERE organisation_id=$1::uuid AND action='catalogue.enquiry_notification_retry'
                 AND resource_type='website_enquiry' AND resource_id=$2
                 AND outcome='success' AND metadata->>'deliveryKind'=$3
               LIMIT 1`,
              [principal.organisationId, row.reference_code, kind],
            );
            if (prior.rows[0]) {
              return { status: 409 as const, error: "notification_already_confirmed", deliveryKind: kind };
            }
          }

          const notice = {
            referenceCode: row.reference_code,
            contactName: row.contact_name,
            contactEmail: row.contact_email || "",
            contactPhone: row.contact_phone || "",
            productName: row.subject.replace(/^Product enquiry:\s*/i, ""),
            category: row.category || undefined,
            message: row.customer_message || "",
            urgency: row.urgency,
            purpose: row.purpose,
          };
          const delivery = await enquiryNotifier.notify(notice, {
            customerAcknowledgement: parsed.data.customerAcknowledgement === true,
            staffNotification: parsed.data.staffNotification === true,
          });
          const outcomes = [
            ...(parsed.data.customerAcknowledgement ? [{
              kind: "customer_acknowledgement", sent: delivery.customerAcknowledgementSent,
              diagnostic: delivery.customerAcknowledgementDiagnostic,
            }] : []),
            ...(parsed.data.staffNotification ? [{
              kind: "staff_notification", sent: delivery.staffNotificationSent,
              diagnostic: delivery.staffNotificationDiagnostic,
            }] : []),
          ];
          for (const outcome of outcomes) {
            await tx.query(
              `INSERT INTO audit_events
               (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
               VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.enquiry_notification_retry',
                       'website_enquiry',$4,$5,$6,$7::jsonb)`,
              [randomUUID(), principal.organisationId, actorId, row.reference_code,
                outcome.sent ? "success" : "failure", String(res.locals.requestId || randomUUID()),
                JSON.stringify({ deliveryKind: outcome.kind, approvedReference: true,
                  diagnostic: outcome.diagnostic || { status: outcome.sent ? "accepted" : "not_confirmed" } })],
            );
          }
          return { status: 200 as const, referenceCode: row.reference_code, delivery };
        });
        res.setHeader("Cache-Control", "no-store");
        if (result.status !== 200) {
          res.status(result.status).json("deliveryKind" in result
            ? { error: result.error, deliveryKind: result.deliveryKind }
            : { error: result.error });
          return;
        }
        res.status(200).json({ referenceCode: result.referenceCode, delivery: result.delivery });

      } catch {
        res.status(503).json({ error: "enquiry_notification_retry_failed" });
      }
    });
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
              price,availability,stock_quantity,customer_minimum_order,customer_maximum_order,minimum_selling_price,
              created_by_user_id,updated_by_user_id)
             VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6::jsonb,$7::text[],$8,$9,$10::numeric,
                     CASE WHEN $11::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,$11::integer,
                     $13::integer,$14::integer,$15::numeric,$12::uuid,$12::uuid)
             RETURNING ${productSelect}`,
            [randomUUID(), principal.organisationId, input.category, input.name, input.description,
              JSON.stringify({ ...input.specifications, originState: input.originState || null, sellerType: input.sellerType, supplierBusinessName: input.supplierBusinessName || null }), input.imageUrls, input.videoUrl || null,
              input.brochureUrl || null, input.price === undefined ? null : String(input.price),
              input.stockQuantity, actorId,input.specifications.customerMinimumOrder,
              input.specifications.customerMaximumOrder ?? null,
              input.price === undefined ? null : String(input.price)]);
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
        const requestedPrice = input.price === undefined ? null : String(input.price);
        if (requestedPrice !== null) {
          const incompatibleTier = await tx.query<{ exists: boolean }>(
            `SELECT EXISTS (
               SELECT 1 FROM catalogue_product_price_tiers
               WHERE product_id=$1::uuid AND is_active=true AND unit_price > $2::numeric
             ) AS exists`,
            [productId, requestedPrice]);
          if (incompatibleTier.rows[0]?.exists) throw new Error("product_price_below_active_bulk_tier");
        }
        const saved = await tx.query<ProductRow>(
          `UPDATE catalogue_products SET category=$3,name=$4,description=$5,specifications=$6::jsonb,image_urls=$7::text[],video_url=$8,brochure_url=$9,
           price=CASE WHEN $10::numeric IS NULL THEN price ELSE $10::numeric END,
           minimum_selling_price=CASE WHEN $10::numeric IS NOT NULL AND price IS DISTINCT FROM $10::numeric
             THEN LEAST(COALESCE(minimum_selling_price,$10::numeric),$10::numeric) ELSE minimum_selling_price END,
           customer_minimum_order=$12,customer_maximum_order=$13,
           availability=CASE WHEN stock_quantity > 0 THEN 'in_stock' ELSE 'out_of_stock' END,workflow_status='draft',rejection_note=NULL,verified=false,payment_enabled=false,is_published=false,published_at=NULL,approved_by_user_id=NULL,approved_at=NULL,updated_by_user_id=$11::uuid,updated_at=now() WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status <> 'archived' RETURNING ${productSelect}`,
          [productId,principal.organisationId,input.category,input.name,input.description,JSON.stringify({ ...input.specifications, originState: input.originState || null, sellerType: input.sellerType, supplierBusinessName: input.supplierBusinessName || null }),input.imageUrls,input.videoUrl||null,input.brochureUrl||null,requestedPrice,actorId,input.specifications.customerMinimumOrder,input.specifications.customerMaximumOrder??null]);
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
      if (error instanceof Error && error.message === "product_price_below_active_bulk_tier") { res.status(409).json({ error: "product_price_below_active_bulk_tier", message: "Update or deactivate bulk tiers before lowering the catalogue price below an active tier." }); return; }
      res.status(503).json({ error: "product_update_temporarily_unavailable" });
    }
  });
  router.delete("/catalogue/products/:productId", requireAnyRole(...decisionRoles), async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    if (!productIdPattern.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      await db.transaction(async tx => {
        const found = await tx.query<{ id: string; name: string }>(
          `SELECT id,name FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE`,
          [productId, principal.organisationId]);
        if (!found.rows[0]) throw new Error("catalogue_product_not_found");
        const refs = await tx.query<{ locations: string; enquiries: string; stockReservations: string; checkoutReservations: string; orders: string }>(
          `SELECT
            (SELECT count(*)::text FROM catalogue_product_locations WHERE product_id=$1::uuid) AS locations,
            (SELECT count(*)::text FROM enquiries WHERE catalogue_product_id=$1::uuid) AS enquiries,
            (SELECT count(*)::text FROM catalogue_stock_reservations WHERE product_id=$1::uuid) AS "stockReservations",
            (SELECT count(*)::text FROM catalogue_checkout_stock_reservations WHERE product_id=$1::uuid) AS "checkoutReservations",
            (SELECT count(*)::text FROM store_guest_order_items WHERE product_id=$1::uuid) AS orders`,
          [productId]);
        const refsRow = refs.rows[0]!;
        if (Object.values(refsRow).some(value => Number(value) > 0)) throw new Error("catalogue_product_has_history");
        const actor = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
           WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active'
           LIMIT 1 FOR SHARE OF u,m`, [principal.organisationId, principal.subject]);
        const actorId = actor.rows[0]?.id;
        if (!actorId) throw new Error("catalogue_permission_denied");
        await tx.query(
          `INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.product_deleted','catalogue_product',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),principal.organisationId,actorId,productId,randomUUID(),JSON.stringify({name:found.rows[0].name})]);
        await tx.query(`DELETE FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid`,[productId,principal.organisationId]);
      });
      res.status(200).json({ deleted: true, productId });
    } catch (error) {
      if (error instanceof Error && error.message === "catalogue_product_not_found") { res.status(404).json({ error: "catalogue_product_not_found" }); return; }
      if (error instanceof Error && error.message === "catalogue_product_has_history") { res.status(409).json({ error: "catalogue_product_has_history", message: "This product has locations, enquiries, reservations or orders. Archive it to preserve business history." }); return; }
      if (error instanceof Error && error.message === "catalogue_permission_denied") { res.status(403).json({ error: "catalogue_permission_denied" }); return; }
      res.status(503).json({ error: "catalogue_product_delete_temporarily_unavailable" });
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
        const existing = await tx.query<{ name: string; stock_quantity: number; is_published: boolean }>(
          `SELECT name,stock_quantity,is_published FROM catalogue_products
           WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE`,
          [productId, principal.organisationId]);
        if (!existing.rows[0]) throw new Error("catalogue_product_not_found");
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
        if (existing.rows[0].is_published && parsed.data.stockQuantity > Number(existing.rows[0].stock_quantity)) {
          await enqueueCustomerProductNotification(tx, {
            productId: row.id, eventType: "restock",
            title: Number(existing.rows[0].stock_quantity) === 0 ? `Back in stock: ${row.name}` : `More stock: ${row.name}`,
            body: "Additional stock is now available in ARFTECH Store.",
          });
        }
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
        if (action === "publish") {
          await enqueueCustomerProductNotification(tx, {
            productId: row.id, eventType: "new_product",
            title: `New product: ${row.name}`,
            body: "A new product has just been added to ARFTECH Store. Explore it now.",
          });
        }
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
    freeShipping: z.boolean().default(false),
    freeShippingCountry: z.string().trim().min(2).max(100).default("Nigeria"),
    freeShippingScope: z.enum(["none","country","states","lgas"]).default("none"),
    freeShippingStates: z.array(z.string().trim().min(2).max(100)).max(37).default([]),
    freeShippingLgas: z.record(z.string(), z.array(z.string().trim().min(1).max(100))).default({}),
    deliveryOffers: z.array(z.object({
      serviceLevel: z.enum(["free","normal","fast"]),
      country: z.string().trim().min(2).max(100).default("Nigeria"),
      scope: z.enum(["country","states","lgas"]),
      states: z.array(z.string().trim().min(2).max(100)).max(37).default([]),
      lgas: z.record(z.string(), z.array(z.string().trim().min(1).max(100))).default({}),
      feeKobo: z.number().int().min(0).max(1000000000),
      deliveryWindow: z.string().trim().min(3).max(80),
      enabled: z.boolean().default(true),
    })).max(15).default([]),
  });
  function deliveryOffersError(offers: Array<{serviceLevel:string;scope:string;states:string[];lgas:Record<string,string[]>;feeKobo:number;deliveryWindow:string}>): string | null {
    for (const level of ["free","normal","fast"]) {
      const group = offers.filter(offer => offer.serviceLevel === level);
      if (group.length > 5) return "maximum_five_delivery_offers_per_service";
      for (const offer of group) {
        if (offer.scope === "states" && !offer.states.length) return "delivery_offer_state_required";
        if (offer.scope === "lgas" && !Object.values(offer.lgas).some(items => items.length > 0)) return "delivery_offer_lga_required";
        if (level === "free" && offer.feeKobo !== 0) return "free_delivery_offer_must_be_zero";
        if (level !== "free" && offer.feeKobo <= 0) return "paid_delivery_offer_fee_required";
      }
    }
    return null;
  }
  function freeShippingCoverageError(value: {
    freeShipping?: boolean; freeShippingScope?: string;
    freeShippingStates?: string[]; freeShippingLgas?: Record<string,string[]>;
  }): string | null {
    if (value.freeShipping !== true) return null;
    if (!value.freeShippingScope || value.freeShippingScope === "none") return "free_delivery_coverage_required";
    if (value.freeShippingScope === "states" && !(value.freeShippingStates?.length)) return "select_at_least_one_free_delivery_state";
    if (value.freeShippingScope === "lgas" && !Object.values(value.freeShippingLgas || {}).some(items => items.length > 0)) return "select_at_least_one_free_delivery_lga";
    return null;
  }

  router.get("/catalogue/products/:productId/locations", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    if (!productIdPattern.test(productId)) { res.status(400).json({ error: "invalid_product_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      const rows = await db.query(
        `SELECT l.id,l.state,l.city,l.stock_location,l.dispatch_point,l.unit_price::text AS unit_price,
                l.stock_quantity,l.is_active,l.free_shipping,l.free_shipping_country,l.free_shipping_scope,
                l.free_shipping_states,l.free_shipping_lgas,l.delivery_offers,l.created_at,l.updated_at,
                 (SELECT count(*)::text FROM catalogue_checkout_stock_reservations r WHERE r.location_id=l.id) AS reservation_count
         FROM catalogue_product_locations l
         JOIN catalogue_products p ON p.id=l.product_id
         WHERE l.product_id=$1::uuid AND p.organisation_id=$2::uuid
         ORDER BY l.state,l.city,l.stock_location`,
        [productId, principal.organisationId]);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ locations: rows.rows.map((row: any) => ({
        id: row.id, state: row.state, city: row.city, stockLocation: row.stock_location,
        dispatchPoint: row.dispatch_point, unitPrice: row.unit_price,
        stockQuantity: Number(row.stock_quantity), isActive: row.is_active, freeShipping: row.free_shipping === true,
        freeShippingCountry: row.free_shipping_country, freeShippingScope: row.free_shipping_scope,
        freeShippingStates: row.free_shipping_states || [], freeShippingLgas: row.free_shipping_lgas || {},
        deliveryOffers: row.delivery_offers || [],
        reservationCount: Number(row.reservation_count || 0),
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
    const coverageError = parsed.success ? freeShippingCoverageError(parsed.data) : null;
    const offersError = parsed.success ? deliveryOffersError(parsed.data.deliveryOffers) : null;
    if (coverageError || offersError) { res.status(400).json({ error: coverageError || offersError }); return; }
    if (!parsed.success) { res.status(400).json({ error: "invalid_product_location", details: parsed.error.flatten() }); return; }
    if (parsed.data.freeShipping === true && !principal.roles.includes("super_admin")) {
      res.status(403).json({ error: "free_shipping_entitlement_requires_super_admin" }); return;
    }
    try {
      const location = await db.transaction(async tx => {
        const product = await tx.query<{ id: string; name: string; is_published: boolean }>(
          `SELECT id,name,is_published FROM catalogue_products
           WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status <> 'archived'
           FOR UPDATE`,
          [productId, principal.organisationId]);
        if (!product.rows[0]) throw new Error("catalogue_product_not_found");
        const input = parsed.data;
        const saved = await tx.query(
          `INSERT INTO catalogue_product_locations
           (id,product_id,state,city,stock_location,dispatch_point,unit_price,stock_quantity,is_active,free_shipping,
            free_shipping_country,free_shipping_scope,free_shipping_states,free_shipping_lgas,delivery_offers)
           VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7::numeric,$8::integer,$9,$10::boolean,$11,$12,$13::text[],$14::jsonb,$15::jsonb)
           RETURNING id,state,city,stock_location,dispatch_point,unit_price::text AS unit_price,
                     stock_quantity,is_active,free_shipping,free_shipping_country,free_shipping_scope,
                     free_shipping_states,free_shipping_lgas,delivery_offers,created_at,updated_at`,
          [randomUUID(), productId, input.state, input.city, input.stockLocation, input.dispatchPoint,
            String(input.unitPrice), input.stockQuantity, input.isActive, input.freeShipping,
            input.freeShippingCountry, input.freeShippingScope, input.freeShippingStates, JSON.stringify(input.freeShippingLgas), JSON.stringify(input.deliveryOffers)]);
        const row = saved.rows[0];
        if (!row) throw new Error("product_location_insert_failed");
        if (product.rows[0].is_published && input.stockQuantity > 0) {
          await enqueueCustomerProductNotification(tx, {
            productId, eventType: "restock",
            title: `New stock available: ${product.rows[0].name}`,
            body: "Additional stock is now available in ARFTECH Store.",
          });
        }
        return {
          id: row.id, state: row.state, city: row.city, stockLocation: row.stock_location,
          dispatchPoint: row.dispatch_point, unitPrice: row.unit_price,
          stockQuantity: Number(row.stock_quantity), isActive: row.is_active, freeShipping: row.free_shipping === true,
          freeShippingCountry: row.free_shipping_country, freeShippingScope: row.free_shipping_scope,
          freeShippingStates: row.free_shipping_states || [], freeShippingLgas: row.free_shipping_lgas || {},
          deliveryOffers: row.delivery_offers || [],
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
    const coverageError = parsed.success ? freeShippingCoverageError(parsed.data) : null;
    const offersError = parsed.success && parsed.data.deliveryOffers !== undefined ? deliveryOffersError(parsed.data.deliveryOffers) : null;
    if (coverageError || offersError) { res.status(400).json({ error: coverageError || offersError }); return; }
    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      res.status(400).json({ error: "invalid_product_location_update", details: parsed.success ? undefined : parsed.error.flatten() }); return;
    }
    const freeShippingConfigTouched = ["freeShipping","freeShippingCountry","freeShippingScope","freeShippingStates","freeShippingLgas"]
      .some(key => Object.prototype.hasOwnProperty.call(parsed.data, key));
    const deliveryOffersTouched = Object.prototype.hasOwnProperty.call(parsed.data, "deliveryOffers");
    const configurationTouched = freeShippingConfigTouched || deliveryOffersTouched;
    if (freeShippingConfigTouched && !principal.roles.includes("super_admin")) {
      res.status(403).json({ error: "free_shipping_entitlement_requires_super_admin" }); return;
    }
    try {
      const location = await db.transaction(async tx => {
        const found = await tx.query<{ id: string; stock_quantity: number; name: string; is_published: boolean }>(
          `SELECT l.id,l.stock_quantity,p.name,p.is_published
           FROM catalogue_product_locations l
           JOIN catalogue_products p ON p.id=l.product_id
           WHERE l.id=$1::uuid AND l.product_id=$2::uuid
             AND p.organisation_id=$3::uuid
           FOR UPDATE OF l,p`,
          [locationId, productId, principal.organisationId]);
        if (!found.rows[0]) throw new Error("product_location_not_found");
        const input = parsed.data;
        let entitlementActorId: string | null = null;
        if (configurationTouched) {
          const actor = await tx.query<{ id: string }>(
            `SELECT u.id FROM platform_users u
             JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
             JOIN organisations o ON o.id=m.organisation_id
             WHERE u.identity_subject=$2 AND u.is_active=true
               AND m.membership_status='active' AND o.status='active'
               AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='super_admin')
             LIMIT 1 FOR SHARE OF u,m`,
            [principal.organisationId, principal.subject]);
          entitlementActorId = actor.rows[0]?.id || null;
          if (!entitlementActorId) throw new Error("catalogue_permission_denied");
        }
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
             is_active=COALESCE($9::boolean,is_active),
             free_shipping=COALESCE($10::boolean,free_shipping),
             free_shipping_country=COALESCE($11,free_shipping_country),
             free_shipping_scope=COALESCE($12,free_shipping_scope),
             free_shipping_states=COALESCE($13::text[],free_shipping_states),
             free_shipping_lgas=COALESCE($14::jsonb,free_shipping_lgas),
             delivery_offers=COALESCE($15::jsonb,delivery_offers), updated_at=now()
           WHERE id=$1::uuid AND product_id=$2::uuid
           RETURNING id,state,city,stock_location,dispatch_point,unit_price::text AS unit_price,
                     stock_quantity,is_active,free_shipping,free_shipping_country,free_shipping_scope,
                     free_shipping_states,free_shipping_lgas,delivery_offers,created_at,updated_at`,
          [locationId, productId, input.state ?? null, input.city ?? null,
            input.stockLocation ?? null, input.dispatchPoint ?? null,
            input.unitPrice === undefined ? null : String(input.unitPrice),
            input.stockQuantity ?? null, input.isActive ?? null, input.freeShipping ?? null,
            input.freeShippingCountry ?? null, input.freeShippingScope ?? null,
            input.freeShippingStates === undefined ? null : input.freeShippingStates,
            input.freeShippingLgas === undefined ? null : JSON.stringify(input.freeShippingLgas),
            input.deliveryOffers === undefined ? null : JSON.stringify(input.deliveryOffers)]);
        const row = saved.rows[0];
        if (!row) throw new Error("product_location_not_found");
        if (input.stockQuantity !== undefined && found.rows[0].is_published &&
            input.stockQuantity > Number(found.rows[0].stock_quantity)) {
          await enqueueCustomerProductNotification(tx, {
            productId, eventType: "restock",
            title: Number(found.rows[0].stock_quantity) === 0
              ? `Back in stock: ${found.rows[0].name}`
              : `More stock: ${found.rows[0].name}`,
            body: "Additional stock is now available in ARFTECH Store.",
          });
        }
        if (freeShippingConfigTouched && entitlementActorId) {
          await tx.query(
            `INSERT INTO audit_events
             (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
             VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.location_free_shipping_updated',
               'catalogue_product_location',$4,'success',$5,$6::jsonb)`,
            [randomUUID(), principal.organisationId, entitlementActorId, row.id, randomUUID(),
              JSON.stringify({ productId, locationId, freeShipping: row.free_shipping === true, freeShippingCountry: row.free_shipping_country, freeShippingScope: row.free_shipping_scope, freeShippingStates: row.free_shipping_states || [], freeShippingLgas: row.free_shipping_lgas || {} })]);
        }
        if (deliveryOffersTouched && entitlementActorId) {
          await tx.query(
            `INSERT INTO audit_events
             (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
             VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.location_delivery_offers_updated',
               'catalogue_product_location',$4,'success',$5,$6::jsonb)`,
            [randomUUID(), principal.organisationId, entitlementActorId, row.id, randomUUID(),
              JSON.stringify({ productId, locationId, offers: row.delivery_offers || [] })]);
        }
        return {
          id: row.id, state: row.state, city: row.city, stockLocation: row.stock_location,
          dispatchPoint: row.dispatch_point, unitPrice: row.unit_price,
          stockQuantity: Number(row.stock_quantity), isActive: row.is_active, freeShipping: row.free_shipping === true,
          freeShippingCountry: row.free_shipping_country, freeShippingScope: row.free_shipping_scope,
          freeShippingStates: row.free_shipping_states || [], freeShippingLgas: row.free_shipping_lgas || {},
          deliveryOffers: row.delivery_offers || [],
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
      if (error instanceof Error && error.message === "catalogue_permission_denied") {
        res.status(403).json({ error: "catalogue_permission_denied" }); return;
      }
      res.status(503).json({ error: "product_location_update_temporarily_unavailable" });
    }
  });

  router.delete("/catalogue/products/:productId/locations/:locationId", requireAnyRole(...decisionRoles), async (req, res) => {
    const principal = req.principal!;
    const productId = typeof req.params.productId === "string" ? req.params.productId : "";
    const locationId = typeof req.params.locationId === "string" ? req.params.locationId : "";
    if (!productIdPattern.test(productId) || !productIdPattern.test(locationId)) { res.status(400).json({ error: "invalid_product_or_location_id" }); return; }
    if (!db || !principal.organisationId) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      await db.transaction(async tx => {
        const found = await tx.query<{ id: string }>(
          `SELECT l.id FROM catalogue_product_locations l JOIN catalogue_products p ON p.id=l.product_id
           WHERE l.id=$1::uuid AND l.product_id=$2::uuid AND p.organisation_id=$3::uuid FOR UPDATE OF l`,
          [locationId,productId,principal.organisationId]);
        if (!found.rows[0]) throw new Error("product_location_not_found");
        const refs = await tx.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM catalogue_checkout_stock_reservations WHERE location_id=$1::uuid`,
          [locationId]);
        if (Number(refs.rows[0]?.count || 0) > 0) throw new Error("location_has_history");
        const actor = await tx.query<{ id: string }>(
          `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
           WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active'
             AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='super_admin')
           LIMIT 1 FOR SHARE OF u,m`, [principal.organisationId,principal.subject]);
        const actorId=actor.rows[0]?.id;if(!actorId)throw new Error("catalogue_permission_denied");
        await tx.query(
          `INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'catalogue.product_location_deleted','catalogue_product_location',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),principal.organisationId,actorId,locationId,randomUUID(),JSON.stringify({productId})]);
        await tx.query(`DELETE FROM catalogue_product_locations WHERE id=$1::uuid AND product_id=$2::uuid`,[locationId,productId]);
      });
      res.status(200).json({deleted:true,locationId});
    } catch(error) {
      if(error instanceof Error && error.message==="product_location_not_found"){res.status(404).json({error:"product_location_not_found"});return;}
      if(error instanceof Error && error.message==="location_has_history"){res.status(409).json({error:"location_has_history",message:"This location has reservation history and cannot be deleted. Mark it inactive instead."});return;}
      if(error instanceof Error && error.message==="catalogue_permission_denied"){res.status(403).json({error:"catalogue_permission_denied"});return;}
      res.status(503).json({error:"product_location_delete_temporarily_unavailable"});
    }
  });


  const ProductPricingPolicySchema = z.object({
    customerMinimumOrder:z.number().int().min(1).max(100000000),
    customerMaximumOrder:z.number().int().min(1).max(100000000).nullable(),
    minimumSellingPrice:z.number().positive().finite(),
    quantityPricingEnabled:z.boolean(),
    reason:z.string().trim().min(3).max(500),
    tiers:z.array(z.object({
      minimumQuantity:z.number().int().min(1).max(100000000),
      maximumQuantity:z.number().int().min(1).max(100000000).nullable(),
      unitPrice:z.number().positive().finite(),
    }).strict()).max(50),
  }).strict().superRefine((v,c)=>{
    if(v.customerMaximumOrder!==null&&v.customerMaximumOrder<v.customerMinimumOrder)
      c.addIssue({code:z.ZodIssueCode.custom,path:["customerMaximumOrder"],message:"Maximum must be at least minimum."});
    if(v.quantityPricingEnabled&&v.tiers.length===0)
      c.addIssue({code:z.ZodIssueCode.custom,path:["tiers"],message:"Add a tier before enabling bulk pricing."});
    const sorted=[...v.tiers].sort((a,b)=>a.minimumQuantity-b.minimumQuantity);
    for(let i=0;i<sorted.length;i++){
      const t=sorted[i]!;
      if(t.maximumQuantity!==null&&t.maximumQuantity<t.minimumQuantity)
        c.addIssue({code:z.ZodIssueCode.custom,path:["tiers",i],message:"Invalid tier quantity range."});
      if(t.minimumQuantity<v.customerMinimumOrder||
        (v.customerMaximumOrder!==null&&(t.maximumQuantity===null||t.maximumQuantity>v.customerMaximumOrder)))
        c.addIssue({code:z.ZodIssueCode.custom,path:["tiers",i],message:"Tier must fit product order limits."});
      if(i>0){
        const prior=sorted[i-1]!;
        if(prior.maximumQuantity===null||prior.maximumQuantity>=t.minimumQuantity)
          c.addIssue({code:z.ZodIssueCode.custom,path:["tiers",i],message:"Quantity tiers must not overlap."});
      }
    }
  });

  router.get("/catalogue/products/:productId/pricing-policy",requireAnyRole("super_admin"),async(req,res)=>{
    const principal=req.principal!,productId=String(req.params.productId||"");
    if(!productIdPattern.test(productId)){res.status(400).json({error:"invalid_product_id"});return;}
    if(!db||!principal.organisationId){res.status(503).json({error:"catalogue_not_configured"});return;}
    try{
      const p=await db.query<{price:string|null;customer_minimum_order:number;customer_maximum_order:number|null;minimum_selling_price:string|null;quantity_pricing_enabled:boolean}>(
        `SELECT price::text AS price,customer_minimum_order,customer_maximum_order,
                minimum_selling_price::text AS minimum_selling_price,quantity_pricing_enabled
         FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid`,[productId,principal.organisationId]);
      if(!p.rows[0]){res.status(404).json({error:"catalogue_product_not_found"});return;}
      const tiers=await db.query<{id:string;minimum_quantity:number;maximum_quantity:number|null;unit_price:string;is_active:boolean}>(
        `SELECT id,minimum_quantity,maximum_quantity,unit_price::text AS unit_price,is_active
         FROM catalogue_product_price_tiers WHERE product_id=$1::uuid ORDER BY minimum_quantity`,[productId]);
      res.setHeader("Cache-Control","no-store");
      res.status(200).json({policy:{standardUnitPrice:p.rows[0].price,
        customerMinimumOrder:Number(p.rows[0].customer_minimum_order),
        customerMaximumOrder:p.rows[0].customer_maximum_order==null?null:Number(p.rows[0].customer_maximum_order),
        minimumSellingPrice:p.rows[0].minimum_selling_price,quantityPricingEnabled:p.rows[0].quantity_pricing_enabled,
        tiers:tiers.rows.map(t=>({id:t.id,minimumQuantity:Number(t.minimum_quantity),
          maximumQuantity:t.maximum_quantity==null?null:Number(t.maximum_quantity),unitPrice:t.unit_price,isActive:t.is_active}))}});
    }catch{res.status(503).json({error:"product_pricing_policy_unavailable"});}
  });

  router.put("/catalogue/products/:productId/pricing-policy",requireAnyRole("super_admin"),async(req,res)=>{
    const principal=req.principal!,productId=String(req.params.productId||"");
    if(!productIdPattern.test(productId)){res.status(400).json({error:"invalid_product_id"});return;}
    if(!db||!principal.organisationId){res.status(503).json({error:"catalogue_not_configured"});return;}
    const parsed=ProductPricingPolicySchema.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_product_pricing_policy",details:parsed.error.flatten()});return;}
    try{
      await db.transaction(async tx=>{
        const actor=await tx.query<{id:string}>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
           JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin'
           WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active'
           LIMIT 1 FOR SHARE OF u,m`,[principal.organisationId,principal.subject]);
        const actorId=actor.rows[0]?.id;
        if(!actorId)throw new Error("active_super_admin_membership_required");
        const found=await tx.query<{price:string|null;customer_minimum_order:number;customer_maximum_order:number|null;minimum_selling_price:string|null;quantity_pricing_enabled:boolean}>(
          `SELECT price::text AS price,customer_minimum_order,customer_maximum_order,
                  minimum_selling_price::text AS minimum_selling_price,quantity_pricing_enabled
           FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE`,[productId,principal.organisationId]);
        const old=found.rows[0];if(!old)throw new Error("catalogue_product_not_found");
        if(old.price==null||!Number.isFinite(Number(old.price))||Number(old.price)<=0)throw new Error("product_standard_price_required");
        const v=parsed.data;
        if(v.minimumSellingPrice>Number(old.price)||v.tiers.some(t=>t.unitPrice<v.minimumSellingPrice||t.unitPrice>Number(old.price)))
          throw new Error("tier_price_outside_selling_price_floor");
        const prior=await tx.query<{minimum_quantity:number;maximum_quantity:number|null;unit_price:string;is_active:boolean}>(
          `SELECT minimum_quantity,maximum_quantity,unit_price::text AS unit_price,is_active
           FROM catalogue_product_price_tiers WHERE product_id=$1::uuid ORDER BY minimum_quantity`,[productId]);
        await tx.query(`DELETE FROM catalogue_product_price_tiers WHERE product_id=$1::uuid`,[productId]);
        await tx.query(
          `UPDATE catalogue_products SET customer_minimum_order=$2,customer_maximum_order=$3,
             minimum_selling_price=$4::numeric,quantity_pricing_enabled=$5,
             updated_by_user_id=$6::uuid,updated_at=now()
           WHERE id=$1::uuid AND organisation_id=$7::uuid`,
          [productId,v.customerMinimumOrder,v.customerMaximumOrder,v.minimumSellingPrice,v.quantityPricingEnabled,actorId,principal.organisationId]);
        for(const t of v.tiers)await tx.query(
          `INSERT INTO catalogue_product_price_tiers(product_id,minimum_quantity,maximum_quantity,unit_price,is_active)
           VALUES($1::uuid,$2,$3,$4::numeric,true)`,[productId,t.minimumQuantity,t.maximumQuantity,t.unitPrice]);
        await tx.query(
          `INSERT INTO catalogue_product_pricing_audit(product_id,actor_user_id,action,before_value,after_value,reason)
           VALUES($1::uuid,$2::uuid,'policy_updated',$3::jsonb,$4::jsonb,$5)`,
          [productId,actorId,JSON.stringify({minimum:old.customer_minimum_order,maximum:old.customer_maximum_order,
            floor:old.minimum_selling_price,enabled:old.quantity_pricing_enabled,tiers:prior.rows}),
            JSON.stringify(v),v.reason]);
      });
      res.setHeader("Cache-Control","no-store");res.status(200).json({updated:true,productId});
    }catch(error){
      const message=error instanceof Error?error.message:"product_pricing_policy_update_failed";
      if(message==="active_super_admin_membership_required"){res.status(403).json({error:message});return;}
      if(message==="catalogue_product_not_found"){res.status(404).json({error:message});return;}
      if(message==="product_standard_price_required"||message==="tier_price_outside_selling_price_floor"){
        res.status(409).json({error:message});return;
      }
      res.status(503).json({error:"product_pricing_policy_update_failed"});
    }
  });


  // Internal financial data: super-admin only. Never included in public catalogue responses.
  const ProductCostProfileSchema = z.object({
    supplierUnitCost: z.number().finite().min(0).max(999999999999.99),
    inboundFreightPerUnit: z.number().finite().min(0).max(999999999999.99).default(0),
    importChargesPerUnit: z.number().finite().min(0).max(999999999999.99).default(0),
    otherLandedCostPerUnit: z.number().finite().min(0).max(999999999999.99).default(0),
    referenceNote: z.string().trim().min(3).max(500),
    reason: z.string().trim().min(3).max(500),
  });

  router.get("/catalogue/products/:productId/cost-profile", requireAnyRole("super_admin"), async (req, res) => {
    const principal=req.principal!, productId=String(req.params.productId||"");
    if(!productIdPattern.test(productId)){res.status(400).json({error:"invalid_product_id"});return;}
    if(!db||!principal.organisationId){res.status(503).json({error:"catalogue_not_configured"});return;}
    try{
      const row=await db.query<{supplier_unit_cost:string;inbound_freight_per_unit:string;import_charges_per_unit:string;other_landed_cost_per_unit:string;total_landed_cost:string;reference_note:string;verified_at:Date|string;updated_at:Date|string}>(
        `SELECT c.supplier_unit_cost::text,c.inbound_freight_per_unit::text,c.import_charges_per_unit::text,
                c.other_landed_cost_per_unit::text,c.total_landed_cost::text,c.reference_note,c.verified_at,c.updated_at
         FROM catalogue_product_cost_profiles c JOIN catalogue_products p ON p.id=c.product_id
         WHERE c.product_id=$1::uuid AND p.organisation_id=$2::uuid`,[productId,principal.organisationId]);
      const v=row.rows[0];
      res.setHeader("Cache-Control","no-store");
      res.status(200).json({costProfile:v?{supplierUnitCost:v.supplier_unit_cost,inboundFreightPerUnit:v.inbound_freight_per_unit,
        importChargesPerUnit:v.import_charges_per_unit,otherLandedCostPerUnit:v.other_landed_cost_per_unit,
        totalLandedCost:v.total_landed_cost,referenceNote:v.reference_note,verifiedAt:new Date(String(v.verified_at)).toISOString(),
        updatedAt:new Date(String(v.updated_at)).toISOString()}:null});
    }catch{res.status(503).json({error:"product_cost_profile_unavailable"});}
  });

  router.put("/catalogue/products/:productId/cost-profile", requireAnyRole("super_admin"), async (req,res)=>{
    const principal=req.principal!,productId=String(req.params.productId||"");
    if(!productIdPattern.test(productId)){res.status(400).json({error:"invalid_product_id"});return;}
    if(!db||!principal.organisationId){res.status(503).json({error:"catalogue_not_configured"});return;}
    const parsed=ProductCostProfileSchema.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_product_cost_profile",details:parsed.error.flatten()});return;}
    try{
      const saved=await db.transaction(async tx=>{
        const actor=await tx.query<{id:string}>(
          `SELECT u.id FROM platform_users u
           JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
           JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin'
           WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active'
           LIMIT 1 FOR SHARE OF u,m`,[principal.organisationId,principal.subject]);
        const actorId=actor.rows[0]?.id;if(!actorId)throw new Error("active_super_admin_membership_required");
        const product=await tx.query<{id:string}>(
          `SELECT id FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE`,
          [productId,principal.organisationId]);
        if(!product.rows[0])throw new Error("catalogue_product_not_found");
        const prior=await tx.query<Record<string,unknown>>(
          `SELECT supplier_unit_cost::text AS "supplierUnitCost",inbound_freight_per_unit::text AS "inboundFreightPerUnit",
                  import_charges_per_unit::text AS "importChargesPerUnit",other_landed_cost_per_unit::text AS "otherLandedCostPerUnit",
                  total_landed_cost::text AS "totalLandedCost",reference_note AS "referenceNote"
           FROM catalogue_product_cost_profiles WHERE product_id=$1::uuid FOR UPDATE`,[productId]);
        const v=parsed.data;
        const total=v.supplierUnitCost+v.inboundFreightPerUnit+v.importChargesPerUnit+v.otherLandedCostPerUnit;
        const active=await tx.query<{unit_price:string}>(
          `SELECT unit_price::text FROM catalogue_product_price_tiers WHERE product_id=$1::uuid AND is_active=true`,[productId]);
        if(active.rows.some(t=>Number(t.unit_price)<total))throw new Error("landed_cost_exceeds_active_bulk_price");
        await tx.query(
          `INSERT INTO catalogue_product_cost_profiles
           (product_id,supplier_unit_cost,inbound_freight_per_unit,import_charges_per_unit,other_landed_cost_per_unit,
            reference_note,verified_by_user_id,verified_at,updated_at)
           VALUES($1::uuid,$2::numeric,$3::numeric,$4::numeric,$5::numeric,$6,$7::uuid,now(),now())
           ON CONFLICT(product_id) DO UPDATE SET supplier_unit_cost=EXCLUDED.supplier_unit_cost,
            inbound_freight_per_unit=EXCLUDED.inbound_freight_per_unit,import_charges_per_unit=EXCLUDED.import_charges_per_unit,
            other_landed_cost_per_unit=EXCLUDED.other_landed_cost_per_unit,reference_note=EXCLUDED.reference_note,
            verified_by_user_id=EXCLUDED.verified_by_user_id,verified_at=now(),updated_at=now()`,
          [productId,v.supplierUnitCost,v.inboundFreightPerUnit,v.importChargesPerUnit,v.otherLandedCostPerUnit,v.referenceNote,actorId]);
        await tx.query(
          `INSERT INTO catalogue_product_cost_audit(product_id,actor_user_id,before_value,after_value,reason)
           VALUES($1::uuid,$2::uuid,$3::jsonb,$4::jsonb,$5)`,
          [productId,actorId,JSON.stringify(prior.rows[0]||{}),JSON.stringify({...v,totalLandedCost:total}),v.reason]);
        return {totalLandedCost:total};
      });
      res.setHeader("Cache-Control","no-store");res.status(200).json({updated:true,productId,costProfile:saved});
    }catch(error){
      const message=error instanceof Error?error.message:"product_cost_profile_update_failed";
      if(message==="active_super_admin_membership_required"){res.status(403).json({error:message});return;}
      if(message==="catalogue_product_not_found"){res.status(404).json({error:message});return;}
      if(message==="landed_cost_exceeds_active_bulk_price"){res.status(409).json({error:message});return;}
      res.status(503).json({error:"product_cost_profile_update_failed"});
    }
  });

  return router;
}


const PUBLIC_SPECIFICATION_KEYS = [
  "brand", "productType", "variant", "model", "material", "colour", "manufacturer",
  "countryOfManufacture", "countryOfOrigin", "distributor", "ingredients", "suitability",
  "expiry", "storage", "warnings", "certification", "dimensions", "gtin", "weight",
  "volume", "packContents", "fullDescription", "keyFeatures", "keyBenefits",
  "applicationInstructions", "safetyInformation", "technicalSpecifications",
] as const;

function publicSpecifications(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  return Object.fromEntries(PUBLIC_SPECIFICATION_KEYS.filter(key => Object.prototype.hasOwnProperty.call(source, key)).map(key => [key, source[key]]));
}

function publicDispatchLocations(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  return value.filter((location): location is Record<string, unknown> => Boolean(location && typeof location === "object" && !Array.isArray(location) && (location as Record<string, unknown>).state && (location as Record<string, unknown>).city)).map(location => ({
    state: location.state, city: location.city, stockLocation: location.stockLocation || null,
    freeShipping: location.freeShipping === true, freeShippingCountry: location.freeShippingCountry || null,
    freeShippingScope: location.freeShippingScope || "none",
    freeShippingStates: Array.isArray(location.freeShippingStates) ? location.freeShippingStates : [],
    freeShippingLgas: location.freeShippingLgas && typeof location.freeShippingLgas === "object" ? location.freeShippingLgas : {},
  }));
}

function publicPresent(row: ProductRow) {
  return {
    id: row.id, category: row.category, name: row.name, description: row.description,
    specifications: publicSpecifications(row.specifications), imageUrls: row.image_urls,
    videoUrl: row.video_url, brochureUrl: row.brochure_url, price: row.price, currency: row.currency,
    stockQuantity: Number(row.stock_quantity), availability: Number(row.stock_quantity) > 0 ? "in_stock" : "out_of_stock",
    customerMinimumOrder: Number(row.customer_minimum_order || 1),
    customerMaximumOrder: row.customer_maximum_order == null ? null : Number(row.customer_maximum_order),
    quantityPricingEnabled: row.quantity_pricing_enabled === true,
    pricingTiers: Array.isArray(row.pricing_tiers) ? row.pricing_tiers : [],
    dispatchLocations: publicDispatchLocations(row.dispatch_locations), paymentEnabled: row.payment_enabled,
  };
}
export function createPublicCatalogueRouter(db?: CatalogueDatabase, organisationSlug = process.env.PUBLIC_CATALOGUE_ORGANISATION_SLUG || "arftech-limited", enquiryNotifier?: PublicEnquiryNotifier): RequestHandler {
  const router = Router();
  router.get("/catalogue/products", async (_req, res) => {
    if (!db) { res.status(503).json({ error: "catalogue_not_configured" }); return; }
    try {
      const rows = await db.query<ProductRow>(
        `SELECT p.id,p.category,p.name,p.description,p.specifications,p.image_urls,p.video_url,p.brochure_url,
                p.price::text AS price,p.currency,p.availability,
                COALESCE((SELECT max(l.stock_quantity) FROM catalogue_product_locations l
                          WHERE l.product_id=p.id AND l.is_active=true),p.stock_quantity) AS stock_quantity,
                p.payment_enabled,p.customer_minimum_order,p.customer_maximum_order,
                NULL::text AS minimum_selling_price,p.quantity_pricing_enabled,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'minimumQuantity',t.minimum_quantity,'maximumQuantity',t.maximum_quantity,
                  'unitPrice',t.unit_price::text) ORDER BY t.minimum_quantity)
                  FROM catalogue_product_price_tiers t
                  WHERE t.product_id=p.id AND t.is_active=true),'[]'::jsonb) AS pricing_tiers,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'state',l.state,'city',l.city,'stockLocation',l.stock_location,
                  'freeShipping',l.free_shipping,'freeShippingCountry',l.free_shipping_country,
                  'freeShippingScope',l.free_shipping_scope,'freeShippingStates',to_jsonb(l.free_shipping_states),
                  'freeShippingLgas',l.free_shipping_lgas)
                  ORDER BY l.state,l.city,l.stock_location)
                  FROM catalogue_product_locations l
                  WHERE l.product_id=p.id AND l.is_active=true AND l.stock_quantity>0),
                  '[]'::jsonb) AS dispatch_locations,
                p.created_at,p.updated_at
         FROM catalogue_products p
         JOIN organisations o ON o.id=p.organisation_id
         WHERE o.slug=$1 AND o.status='active'
           AND p.workflow_status='approved' AND p.is_published=true AND p.verified=true
         ORDER BY p.category,p.published_at DESC,p.name ASC
         LIMIT 100`,
        [organisationSlug]);
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.status(200).json({ products: rows.rows.map(publicPresent) });
    } catch {
      res.status(503).json({ error: "public_catalogue_temporarily_unavailable" });
    }
  });

  const publicEnquiryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 5,
    standardHeaders: "draft-8", legacyHeaders: false,
    // Cloudflare Workers does not provide Express's socket-derived req.ip.
    // Use only Cloudflare's trusted connecting-IP header; never trust
    // caller-controlled X-Forwarded-For for public rate-limit identity.
    keyGenerator: req => {
      const clientIp = req.get("cf-connecting-ip");
      return clientIp ? `cf:${clientIp.trim().toLowerCase()}` : "cf:unknown";
    },
    validate: false,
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
