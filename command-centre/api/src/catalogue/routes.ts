import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { RequestHandler } from "express";
import { requireAnyRole, requireAuthenticated } from "../security/authorization.js";
import type { ApprovalTransaction } from "../approvals/postgres-approval-repository.js";

interface CatalogueDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: ApprovalTransaction) => Promise<T>): Promise<T>;
}
const roles = ["super_admin", "executive", "division_lead", "project_manager", "staff"] as const;
const categories = ["Agriculture", "Health and wellness", "Phones and accessories", "ICT infrastructure"] as const;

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
const ProductInputSchema = z.object({
  category: z.enum(categories),
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().min(10).max(4000),
  specifications: z.record(z.string(), z.unknown()).default({}),
  imageUrls: z.array(httpsUrl).max(3).default([]),
  videoUrl: httpsUrl.optional().or(z.literal("")),
  brochureUrl: httpsUrl.optional().or(z.literal("")),
  price: z.union([z.number().positive().finite(), z.string().regex(/^\d{1,12}(\.\d{1,2})?$/)]).optional(),
  availability: z.enum(["in_stock", "limited", "out_of_stock", "on_request"]).default("on_request"),
});
type ProductInput = z.infer<typeof ProductInputSchema>;

interface ProductRow {
  id: string; category: string; name: string; description: string;
  specifications: Record<string, unknown>; image_urls: string[];
  video_url: string | null; brochure_url: string | null; price: string | null;
  currency: string; availability: string; verified: boolean; payment_enabled: boolean;
  workflow_status: string; is_published: boolean; created_at: Date | string; updated_at: Date | string;
}
const productSelect = `id,category,name,description,specifications,image_urls,video_url,brochure_url,
  price::text AS price,currency,availability,verified,payment_enabled,workflow_status,is_published,created_at,updated_at`;
function present(row: ProductRow) {
  return { id: row.id, category: row.category, name: row.name, description: row.description,
    specifications: row.specifications, imageUrls: row.image_urls, videoUrl: row.video_url,
    brochureUrl: row.brochure_url, price: row.price, currency: row.currency,
    availability: row.availability, verified: row.verified, paymentEnabled: row.payment_enabled,
    workflowStatus: row.workflow_status, isPublished: row.is_published,
    createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString() };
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
              price,availability,created_by_user_id,updated_by_user_id)
             VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6::jsonb,$7::text[],$8,$9,$10::numeric,$11,$12::uuid,$12::uuid)
             RETURNING ${productSelect}`,
            [randomUUID(), principal.organisationId, input.category, input.name, input.description,
              JSON.stringify(input.specifications), input.imageUrls, input.videoUrl || null,
              input.brochureUrl || null, input.price === undefined ? null : String(input.price),
              input.availability, actorId]);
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

  return router;
}
