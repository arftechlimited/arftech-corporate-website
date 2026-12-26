import { randomUUID } from "node:crypto";
import { raw, Router, type RequestHandler } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";
import type { PromotionalDatabase } from "./contracts.js";

interface PromotionalMediaBucket { put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: { httpMetadata?: { contentType?: string; cacheControl?: string }; customMetadata?: Record<string,string> }): Promise<unknown>; }

const mediaTypes = ["image", "video", "animation", "text"] as const;
const statuses = ["draft", "published", "paused"] as const;
const destinations = ["homepage", "store"] as const;
const urlSchema = z.string().trim().url().max(2048).refine(value => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password &&
      !["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(parsed.hostname.toLowerCase());
  } catch { return false; }
}, "Use a public HTTPS link.");
const inputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().max(1600).default(""),
  mediaType: z.enum(mediaTypes),
  destinationScope: z.enum(destinations).default("homepage"),
  mediaUrl: urlSchema.nullable().optional(),
  destinationUrl: urlSchema.nullable().optional(),
  buttonLabel: z.string().trim().max(48).nullable().optional(),
  imageAlt: z.string().trim().max(240).default(""),
  mediaFit: z.enum(["contain", "cover"]).default("contain"),
  status: z.enum(statuses).default("draft"),
  displayOrder: z.number().int().min(0).max(10000).default(0),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
}).superRefine((value, ctx) => {
  if (value.mediaType !== "text" && !value.mediaUrl) ctx.addIssue({code:"custom",path:["mediaUrl"],message:"A media URL is required."});
  if (value.mediaType === "text" && value.mediaUrl) ctx.addIssue({code:"custom",path:["mediaUrl"],message:"Text-only posters do not use a media URL."});
  if (value.startsAt && value.endsAt && Date.parse(value.endsAt) <= Date.parse(value.startsAt)) ctx.addIssue({code:"custom",path:["endsAt"],message:"End time must be after start time."});
});
type Input = z.infer<typeof inputSchema>;
const selectFields = "id,title,body,media_type,media_url,destination_scope,destination_url,button_label,image_alt,media_fit,status,display_order,starts_at,ends_at,created_at,updated_at";
function present(row: Record<string, unknown>) {
  return {
    id: row.id, title: row.title, body: row.body, mediaType: row.media_type,
    mediaUrl: row.media_url, destinationScope: row.destination_scope ?? "homepage", destinationUrl: row.destination_url, buttonLabel: row.button_label,
    imageAlt: row.image_alt, mediaFit: row.media_fit, status: row.status,
    displayOrder: Number(row.display_order), startsAt: row.starts_at instanceof Date ? row.starts_at.toISOString() : row.starts_at,
    endsAt: row.ends_at instanceof Date ? row.ends_at.toISOString() : row.ends_at,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
}
async function actorId(db: PromotionalDatabase, organisationId: string, subject: string) {
  const result = await db.query<{id:string}>(`SELECT u.id FROM platform_users u
    JOIN organisation_memberships m ON m.user_id=u.id AND m.organisation_id=$1::uuid
    JOIN user_roles r ON r.user_id=u.id AND r.role='super_admin' AND r.division_id IS NULL
    JOIN organisations o ON o.id=m.organisation_id AND o.status='active'
    WHERE u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active'
    LIMIT 1`, [organisationId, subject]);
  return result.rows[0]?.id;
}
const mediaMime = new Map([
  ["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"],
  ["image/avif", "avif"], ["image/gif", "gif"],
  ["video/mp4", "mp4"], ["video/webm", "webm"], ["video/quicktime", "mov"],
]);
function validMediaSignature(bytes: Buffer, mime: string): boolean {
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/png") return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mime === "image/gif") return bytes.subarray(0,6).toString("ascii").startsWith("GIF8");
  if (mime === "image/webp") return bytes.subarray(0,4).toString("ascii") === "RIFF" && bytes.subarray(8,12).toString("ascii") === "WEBP";
  if (mime === "image/avif") return bytes.subarray(4,12).toString("ascii").includes("ftypavif") || bytes.subarray(4,12).toString("ascii").includes("ftypavis");
  if (mime === "video/mp4" || mime === "video/quicktime") return bytes.subarray(4,8).toString("ascii") === "ftyp";
  if (mime === "video/webm") return bytes.subarray(0,4).equals(Buffer.from([26,69,223,163]));
  return false;
}
export function createPromotionalAdminRouter(db?: PromotionalDatabase, mediaBucket?: PromotionalMediaBucket, publicMediaBaseUrl = "https://media.arftech.com.ng"): RequestHandler {
  const router = Router();
  router.use(requireAnyRole("super_admin"));
  router.get("/promotional-posts/campaigns", async (req, res) => {
    const org = req.principal?.organisationId;
    if (!db || !org) { res.status(503).json({ error: "promotional_campaign_history_unavailable" }); return; }
    try {
      const result = await db.query(`SELECT o.post_id, o.campaign_id, p.title, p.destination_scope, o.status, o.attempts, o.recipient_count, o.next_attempt_at, o.last_error, o.created_at, o.sent_at FROM promotional_campaign_outbox o JOIN promotional_posts p ON p.id=o.post_id WHERE p.organisation_id=$1::uuid ORDER BY o.created_at DESC LIMIT 50`, [org]);
      const iso = (value: unknown) => value instanceof Date ? value.toISOString() : value ?? null;
      res.setHeader("Cache-Control", "no-store");
      res.json({ campaigns: result.rows.map((row: Record<string, unknown>) => ({ postId: row.post_id, campaignId: row.campaign_id, title: row.title, destinationScope: row.destination_scope ?? "homepage", status: row.status, attempts: Number(row.attempts ?? 0), recipientCount: row.recipient_count == null ? null : Number(row.recipient_count), nextAttemptAt: iso(row.next_attempt_at), lastError: row.last_error ?? null, createdAt: iso(row.created_at), sentAt: iso(row.sent_at) })) });
    } catch { res.status(503).json({ error: "promotional_campaign_history_unavailable" }); }
  });
  router.post("/promotional-posts/media", raw({ type: "application/octet-stream", limit: "200mb" }), async (req,res) => {
    const org=req.principal?.organisationId, subject=req.principal?.subject;
    if (!mediaBucket || !db || !org || !subject) { res.status(503).json({error:"promotional_media_upload_unavailable"}); return; }
    try {
      const actor=await actorId(db,org,subject);
      if (!actor) { res.status(403).json({error:"active_super_admin_membership_required"}); return; }
    } catch {
      res.status(503).json({error:"promotional_media_upload_unavailable"});
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) { res.status(400).json({error:"media_file_required"}); return; }
    const mime=String(req.header("x-media-content-type") || "").toLowerCase().split(";")[0]?.trim() ?? "";
    const extension=mediaMime.get(mime);
    if (!extension) { res.status(415).json({error:"unsupported_media_type",message:"Use JPEG, PNG, WebP, AVIF, GIF, MP4, WebM or MOV."}); return; }
    const maxBytes=mime.startsWith("video/") ? 200*1024*1024 : 15*1024*1024;
    if (req.body.length > maxBytes) { res.status(413).json({error:"media_file_too_large",maxBytes}); return; }
    if (!validMediaSignature(req.body,mime)) { res.status(415).json({error:"media_content_type_mismatch"}); return; }
    try {
      const key="promotional/"+org+"/"+randomUUID()+"."+extension;
      await mediaBucket.put(key,req.body,{httpMetadata:{contentType:mime,cacheControl:"public, max-age=31536000, immutable"},customMetadata:{organisationId:org,assetType:"promotional-post"}});
      res.setHeader("Cache-Control","no-store");
      res.status(201).json({mediaUrl:publicMediaBaseUrl.replace(/\/$/,"")+"/"+key,mediaType:mime,bytes:req.body.length});
    } catch {
      res.status(503).json({error:"promotional_media_upload_failed"});
    }
  });
  router.get("/promotional-posts", async (req,res) => {
    const org=req.principal?.organisationId;
    if(!db||!org){res.status(503).json({error:"promotional_posts_unavailable"});return;}
    try {
      const rows=await db.query(`SELECT ${selectFields} FROM promotional_posts WHERE organisation_id=$1::uuid ORDER BY display_order,created_at DESC`,[org]);
      res.setHeader("Cache-Control","no-store");res.json({posts:rows.rows.map(present)});
    } catch {res.status(503).json({error:"promotional_posts_unavailable"});}
  });
  router.post("/promotional-posts", async (req,res) => {
    const org=req.principal?.organisationId, subject=req.principal?.subject;
    const parsed=inputSchema.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_promotional_post",details:parsed.error.issues.map(i=>({field:i.path.join("."),message:i.message}))});return;}
    if(!db||!org||!subject){res.status(503).json({error:"promotional_posts_unavailable"});return;}
    try {
      const actor=await actorId(db,org,subject);if(!actor){res.status(403).json({error:"active_super_admin_membership_required"});return;}
      const v=parsed.data;
      const result=await db.query(`INSERT INTO promotional_posts
        (id,organisation_id,title,body,media_type,media_url,destination_scope,destination_url,button_label,image_alt,media_fit,status,display_order,starts_at,ends_at,created_by,updated_by)
        VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)
        RETURNING ${selectFields}`,[randomUUID(),org,v.title,v.body,v.mediaType,v.mediaUrl??null,v.destinationScope,v.destinationUrl??null,v.buttonLabel??null,v.imageAlt,v.mediaFit,v.status,v.displayOrder,v.startsAt??null,v.endsAt??null,actor]);
      res.status(201).json({post:present(result.rows[0]!)});
    } catch (error) { console.error("[promotional-posts] create failed", error); res.status(503).json({error:"promotional_post_create_failed"}); }
  });
  router.patch("/promotional-posts/:id", async (req,res) => {
    const org=req.principal?.organisationId, subject=req.principal?.subject, id=String(req.params.id??"");
    const parsed=inputSchema.partial().safeParse(req.body);
    if(!z.string().uuid().safeParse(id).success||!parsed.success||Object.keys(parsed.data).length===0){res.status(400).json({error:"invalid_promotional_post_update"});return;}
    if(!db||!org||!subject){res.status(503).json({error:"promotional_posts_unavailable"});return;}
    try {
      const actor=await actorId(db,org,subject);if(!actor){res.status(403).json({error:"active_super_admin_membership_required"});return;}
      const current=await db.query<Record<string,unknown>>(`SELECT ${selectFields} FROM promotional_posts WHERE id=$1::uuid AND organisation_id=$2::uuid`,[id,org]);
      if(!current.rows[0]){res.status(404).json({error:"promotional_post_not_found"});return;}
      const old=present(current.rows[0]);
      const merged=inputSchema.safeParse({...old,...parsed.data});
      if(!merged.success){res.status(400).json({error:"invalid_promotional_post",details:merged.error.issues.map(i=>({field:i.path.join("."),message:i.message}))});return;}
      const v=merged.data;
      const result=await db.query(`UPDATE promotional_posts SET title=$3,body=$4,media_type=$5,media_url=$6,destination_scope=$7,destination_url=$8,button_label=$9,image_alt=$10,media_fit=$11,status=$12,display_order=$13,starts_at=$14,ends_at=$15,updated_by=$16,updated_at=now()
        WHERE id=$1::uuid AND organisation_id=$2::uuid RETURNING ${selectFields}`,[id,org,v.title,v.body,v.mediaType,v.mediaUrl??null,v.destinationScope,v.destinationUrl??null,v.buttonLabel??null,v.imageAlt,v.mediaFit,v.status,v.displayOrder,v.startsAt??null,v.endsAt??null,actor]);
      res.json({post:present(result.rows[0]!)});
    } catch (error) { console.error("[promotional-posts] update failed", { postId: id, error }); res.status(503).json({error:"promotional_post_update_failed"}); }
  });
  router.delete("/promotional-posts/:id", async (req,res) => {
    const org=req.principal?.organisationId,subject=req.principal?.subject,id=String(req.params.id??"");
    if(!z.string().uuid().safeParse(id).success){res.status(400).json({error:"invalid_promotional_post_id"});return;}
    if(!db||!org||!subject){res.status(503).json({error:"promotional_posts_unavailable"});return;}
    try {
      const actor=await actorId(db,org,subject);if(!actor){res.status(403).json({error:"active_super_admin_membership_required"});return;}
      const result=await db.query("DELETE FROM promotional_posts WHERE id=$1::uuid AND organisation_id=$2::uuid RETURNING id",[id,org]);
      if(!result.rows[0]){res.status(404).json({error:"promotional_post_not_found"});return;}
      res.status(200).json({deleted:true,id});
    } catch {res.status(503).json({error:"promotional_post_delete_failed"});}
  });
  return router;
}
export function createPublicPromotionalPostsRouter(db?: PromotionalDatabase): RequestHandler {
  const router=Router();
  router.get("/promotional-posts",async(req,res)=>{
    if(!db){res.status(503).json({error:"promotional_posts_unavailable"});return;}
    try {
      const rows=await db.query(`SELECT id,title,body,media_type,media_url,destination_url,button_label,image_alt,media_fit,display_order,starts_at,ends_at
        FROM promotional_posts WHERE status='published' AND destination_scope=$1 AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>now())
        ORDER BY display_order,created_at DESC LIMIT 20`,[req.query.destination === "store" ? "store" : "homepage"]);
      if (req.query.destination === "store") {
        res.setHeader("Cache-Control","public, max-age=60, s-maxage=60");
      } else {
        res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, max-age=0");
        res.setHeader("Pragma","no-cache");
        res.setHeader("Expires","0");
      }
      res.json({posts:rows.rows.map(present)});
    } catch {res.status(503).json({error:"promotional_posts_unavailable"});}
  });
  return router;
}
