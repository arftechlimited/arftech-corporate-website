import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAnyRole, requireAuthenticated } from "../security/authorization.js";
import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";

const ItemSchema = z.object({
  description: z.string().trim().min(2).max(240),
  quantity: z.number().positive().max(100000),
  unitPrice: z.number().min(0).max(100000000000),
});
const CreateQuoteSchema = z.object({
  enquiryId: z.string().uuid(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/).default("NGN"),
  items: z.array(ItemSchema).min(1).max(50),
  discountAmount: z.number().min(0).default(0),
  deliveryFee: z.number().min(0).default(0),
  taxAmount: z.number().min(0).default(0),
  notes: z.string().max(4000).nullable().optional(),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
type QuoteItem = z.infer<typeof ItemSchema>;
export type QuoteMail = {
  to: string; quoteNumber: string; customerName: string; currency: string;
  items: Array<QuoteItem & { lineTotal: number }>;
  subtotal: number; discountAmount: number; deliveryFee: number; taxAmount: number;
  totalAmount: number; notes: string | null; validUntil: string | null;
};
export interface QuotationEmailSender { send(message: QuoteMail): Promise<string> }

function money(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function safe(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[c]!);
}

export class ResendQuotationEmailSender implements QuotationEmailSender {
  constructor(private readonly apiKey: string, private readonly from: string, private readonly fetcher: typeof fetch = fetch) {
    if (!apiKey || apiKey.trim() !== apiKey || !from || from.trim() !== from || !from.includes("@")) {
      throw new Error("invalid_quotation_email_configuration");
    }
  }
  async send(q: QuoteMail): Promise<string> {
    const rows = q.items.map(item => `<tr><td>${safe(item.description)}</td><td style="text-align:right">${item.quantity}</td><td style="text-align:right">${q.currency} ${item.unitPrice.toFixed(2)}</td><td style="text-align:right">${q.currency} ${item.lineTotal.toFixed(2)}</td></tr>`).join("");
    const html = `<div style="font-family:Arial,sans-serif;max-width:720px;margin:auto;color:#202820"><p style="letter-spacing:2px">ARFTECH LIMITED</p><h1>Price quotation</h1><p>Quotation: <b>${safe(q.quoteNumber)}</b></p><p>Prepared for ${safe(q.customerName)}</p><table style="width:100%;border-collapse:collapse"><thead><tr><th align="left">Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p>Subtotal: ${q.currency} ${q.subtotal.toFixed(2)}<br>Discount: ${q.currency} ${q.discountAmount.toFixed(2)}<br>Delivery: ${q.currency} ${q.deliveryFee.toFixed(2)}<br>Tax: ${q.currency} ${q.taxAmount.toFixed(2)}</p><h2>Total: ${q.currency} ${q.totalAmount.toFixed(2)}</h2>${q.validUntil ? `<p>Valid until: ${safe(q.validUntil)}</p>` : ""}${q.notes ? `<p>${safe(q.notes)}</p>` : ""}<p>Thank you for considering ARFTECH LIMITED.</p><p>Innovating Africa. Empowering the World.</p></div>`;
    const textBody = [
      "ARFTECH LIMITED — PRICE QUOTATION", "Quotation: " + q.quoteNumber, "Prepared for: " + q.customerName, "",
      ...q.items.map(i => i.description + " | " + i.quantity + " x " + q.currency + " " + i.unitPrice.toFixed(2) + " = " + q.currency + " " + i.lineTotal.toFixed(2)),
      "", "Subtotal: " + q.currency + " " + q.subtotal.toFixed(2), "Discount: " + q.currency + " " + q.discountAmount.toFixed(2),
      "Delivery: " + q.currency + " " + q.deliveryFee.toFixed(2), "Tax: " + q.currency + " " + q.taxAmount.toFixed(2),
      "TOTAL: " + q.currency + " " + q.totalAmount.toFixed(2), q.validUntil ? "Valid until: " + q.validUntil : "",
      q.notes ?? "", "Innovating Africa. Empowering the World.",
    ].filter(Boolean).join("\n");
    const response = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + this.apiKey, "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": "arftech-quote-" + q.quoteNumber },
      body: JSON.stringify({ from: this.from, to: [q.to], subject: "ARFTECH quotation " + q.quoteNumber, html, text: textBody }),
      signal: AbortSignal.timeout(10000), redirect: "error",
    });
    if (!response.ok) throw new Error("quotation_email_delivery_failed");
    const data = await response.json() as { id?: unknown };
    if (typeof data.id !== "string" || !data.id) throw new Error("quotation_email_provider_response_invalid");
    return data.id;
  }
}

export function createQuotationRouter(db?: ApprovalDatabase, mailer?: QuotationEmailSender) {
  const router = Router();
  const unavailable = (res: any) => res.status(503).json({ error: "quotation_data_source_not_configured" });
  const scope = (p: any) => ({
    organisationId: p.organisationId, actorSubject: p.subject, divisionIds: p.divisionIds,
    organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
  });

  router.get("/quotations", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async (req, res) => {
    const p = req.principal!;
    if (!db || !p.organisationId) return unavailable(res);
    const enquiryId = typeof req.query.enquiryId === "string" ? req.query.enquiryId : null;
    if (enquiryId && !z.string().uuid().safeParse(enquiryId).success) return res.status(400).json({ error: "invalid_enquiry_id" });
    try {
      const rows = await db.query<any>(
        `SELECT q.id,q.enquiry_id,q.parent_quotation_id,q.quote_number,q.customer_name,q.customer_email,q.currency,q.items,
          q.subtotal,q.discount_amount,q.delivery_fee,q.tax_amount,q.total_amount,q.notes,q.valid_until,
          q.status,q.customer_response_status,q.customer_response_note,q.customer_responded_at,q.created_at,q.updated_at,q.sent_at
         FROM crm_quotations q
         JOIN organisation_memberships m ON m.organisation_id=q.organisation_id
         JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
         JOIN organisations o ON o.id=q.organisation_id AND o.status='active'
         WHERE q.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
           AND ($3::uuid IS NULL OR q.enquiry_id=$3::uuid)
           AND ($4::boolean=true OR EXISTS (SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id
             AND (e.division_id=ANY($5::text[]) OR e.owner_user_id=u.id)))
         ORDER BY q.created_at DESC LIMIT 200`,
        [p.organisationId,p.subject,enquiryId,scope(p).organisationWide,p.divisionIds]);
      return res.json({ emailDeliveryConfigured: Boolean(mailer), quotations: rows.rows.map((r:any)=>({
        id:r.id,enquiryId:r.enquiry_id,parentQuotationId:r.parent_quotation_id,quoteNumber:r.quote_number,customerName:r.customer_name,customerEmail:r.customer_email,
        currency:r.currency,items:r.items,subtotal:Number(r.subtotal),discountAmount:Number(r.discount_amount),
        deliveryFee:Number(r.delivery_fee),taxAmount:Number(r.tax_amount),totalAmount:Number(r.total_amount),
        notes:r.notes,validUntil:r.valid_until,status:r.status,customerResponseStatus:r.customer_response_status,customerResponseNote:r.customer_response_note,customerRespondedAt:r.customer_responded_at?new Date(r.customer_responded_at).toISOString():null,createdAt:new Date(r.created_at).toISOString(),
        updatedAt:new Date(r.updated_at).toISOString(),sentAt:r.sent_at?new Date(r.sent_at).toISOString():null,
      })) });
    } catch { return res.status(503).json({ error: "quotations_temporarily_unavailable" }); }
  });


  router.get("/orders", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    try{
      const rows=await db.query<any>(`SELECT o.id,o.order_number,o.quotation_id,o.enquiry_id,o.customer_name,o.customer_email,
        o.currency,o.items,o.subtotal,o.discount_amount,o.delivery_fee,o.tax_amount,o.total_amount,o.status,o.created_at,o.updated_at,
        q.quote_number FROM crm_orders o JOIN crm_quotations q ON q.id=o.quotation_id AND q.organisation_id=o.organisation_id
        JOIN organisation_memberships m ON m.organisation_id=o.organisation_id
        JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
        WHERE o.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
          AND ($3::boolean=true OR EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id
            AND (e.division_id=ANY($4::text[]) OR e.owner_user_id=u.id)))
        ORDER BY o.created_at DESC LIMIT 200`,
        [p.organisationId,p.subject,scope(p).organisationWide,p.divisionIds]);
      return res.json({orders:rows.rows.map((r:any)=>({id:r.id,orderNumber:r.order_number,quotationId:r.quotation_id,
        quoteNumber:r.quote_number,enquiryId:r.enquiry_id,customerName:r.customer_name,customerEmail:r.customer_email,
        currency:r.currency,items:r.items,subtotal:Number(r.subtotal),discountAmount:Number(r.discount_amount),
        deliveryFee:Number(r.delivery_fee),taxAmount:Number(r.tax_amount),totalAmount:Number(r.total_amount),
        status:r.status,createdAt:new Date(r.created_at).toISOString(),updatedAt:new Date(r.updated_at).toISOString()}))});
    }catch{return res.status(503).json({error:"orders_temporarily_unavailable"});}
  });

  router.post("/quotations/:quotationId/convert-to-order", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const found=await tx.query<any>(`SELECT q.* FROM crm_quotations q WHERE q.id=$1::uuid AND q.organisation_id=$2::uuid
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id
            AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid))
          FOR UPDATE`,[id.data,p.organisationId,scope(p).organisationWide,p.divisionIds,actor.rows[0].id]);
        const quote=found.rows[0];if(!quote)return {kind:"not_found" as const};
        if(!(quote.status==="accepted"||quote.customer_response_status==="accepted"))return {kind:"not_accepted" as const};
        const existing=await tx.query<any>(`SELECT id,order_number,status FROM crm_orders
          WHERE organisation_id=$1::uuid AND quotation_id=$2::uuid FOR UPDATE`,[p.organisationId,id.data]);
        if(existing.rows[0])return {kind:"existing" as const,order:existing.rows[0]};
        const orderId=randomUUID(),orderNumber="ARF-ORD-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomUUID().slice(0,6).toUpperCase();
        const inserted=await tx.query<any>(`INSERT INTO crm_orders
          (id,organisation_id,quotation_id,enquiry_id,order_number,customer_name,customer_email,currency,items,
           subtotal,discount_amount,delivery_fee,tax_amount,total_amount,status,created_by_user_id)
          VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,'pending_confirmation',$15::uuid)
          ON CONFLICT(organisation_id,quotation_id) DO NOTHING
          RETURNING id,order_number,status`,
          [orderId,p.organisationId,quote.id,quote.enquiry_id,orderNumber,quote.customer_name,quote.customer_email,quote.currency,
           JSON.stringify(quote.items),quote.subtotal,quote.discount_amount,quote.delivery_fee,quote.tax_amount,quote.total_amount,actor.rows[0].id]);
        let order=inserted.rows[0];
        if(!order){
          const raced=await tx.query<any>(`SELECT id,order_number,status FROM crm_orders WHERE organisation_id=$1::uuid AND quotation_id=$2::uuid`,[p.organisationId,id.data]);
          order=raced.rows[0];
        }
        if(inserted.rows[0]){
          await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
            VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.created','crm_order',$4,'success',$5,$6::jsonb)`,
            [randomUUID(),p.organisationId,actor.rows[0].id,order.id,randomUUID(),JSON.stringify({orderNumber,quotationId:quote.id,quoteNumber:quote.quote_number,totalAmount:Number(quote.total_amount)})]);
        }
        return {kind:inserted.rows[0]?"created" as const:"existing" as const,order};
      });
      if(result.kind==="not_found")return res.status(404).json({error:"quotation_not_found_or_forbidden"});
      if(result.kind==="not_accepted")return res.status(409).json({error:"customer_acceptance_required"});
      return res.status(result.kind==="created"?201:200).json({created:result.kind==="created",order:{id:result.order.id,orderNumber:result.order.order_number,status:result.order.status}});
    }catch{return res.status(409).json({error:"order_conversion_conflict"});}
  });

  router.patch("/orders/:orderId/status", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const parsed=z.object({status:z.enum(["confirmed","processing","fulfilled","cancelled"])}).safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!parsed.success)return res.status(400).json({error:"invalid_order_status"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' FOR SHARE`,
          [p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const current=await tx.query<any>(`SELECT o.id,o.order_number,o.status FROM crm_orders o
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id
            AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid)) FOR UPDATE`,
          [id.data,p.organisationId,scope(p).organisationWide,p.divisionIds,actor.rows[0].id]);
        const order=current.rows[0];if(!order)return {kind:"not_found" as const};
        const allowed:Record<string,string[]>={pending_confirmation:["confirmed","cancelled"],confirmed:["processing","cancelled"],processing:["fulfilled","cancelled"]};
        if(!allowed[order.status]?.includes(parsed.data.status))return {kind:"invalid_transition" as const};
        await tx.query(`UPDATE crm_orders SET status=$3,updated_at=now() WHERE id=$1::uuid AND organisation_id=$2::uuid`,
          [id.data,p.organisationId,parsed.data.status]);
        await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.status_changed','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({orderNumber:order.order_number,from:order.status,to:parsed.data.status})]);
        return {kind:"updated" as const};
      });
      if(result.kind==="not_found")return res.status(404).json({error:"order_not_found_or_forbidden"});
      if(result.kind==="invalid_transition")return res.status(409).json({error:"invalid_order_status_transition"});
      return res.json({updated:true,status:parsed.data.status});
    }catch{return res.status(409).json({error:"order_status_update_failed"});}
  });

  router.get("/quotations/:quotationId/history", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async (req,res) => {
    const p=req.principal!;
    if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    try {
      const rows=await db.query<any>(`SELECT a.action,a.outcome,a.metadata,a.occurred_at,
          u.display_name AS actor_name,u.email AS actor_email
        FROM audit_events a
        JOIN crm_quotations q ON q.id::text=a.resource_id AND q.organisation_id=a.organisation_id
        JOIN organisation_memberships m ON m.organisation_id=q.organisation_id
        JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
        WHERE q.id=$1::uuid AND q.organisation_id=$2::uuid AND u.identity_subject=$3
          AND m.membership_status='active'
          AND ($4::boolean=true OR EXISTS (SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id
            AND (e.division_id=ANY($5::text[]) OR e.owner_user_id=u.id)))
          AND a.resource_type='crm_quotation'
          AND a.action IN ('crm.quotation.created','crm.quotation.updated','crm.quotation.approved',
            'crm.quotation.rejected','crm.quotation.email_sent','crm.quotation.customer_response_recorded','crm.quotation.revision_created')
        ORDER BY a.occurred_at DESC LIMIT 100`,
        [id.data,p.organisationId,p.subject,scope(p).organisationWide,p.divisionIds]);
      return res.json({history:rows.rows.map((r:any)=>({
        action:r.action,outcome:r.outcome,metadata:r.metadata||{},
        occurredAt:new Date(r.occurred_at).toISOString(),
        actorName:r.actor_name||r.actor_email||"Authorised staff",
        actorEmail:r.actor_email||null
      }))});
    } catch { return res.status(503).json({error:"quotation_history_unavailable"}); }
  });

  router.post("/quotations", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async (req,res) => {
    const p=req.principal!;
    if(!db||!p.organisationId)return unavailable(res);
    const parsed=CreateQuoteSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"invalid_quotation"});
    const currency=parsed.data.currency.toUpperCase();
    const items=parsed.data.items.map(i=>({...i,lineTotal:money(i.quantity*i.unitPrice)}));
    const subtotal=money(items.reduce((sum,i)=>sum+i.lineTotal,0));
    const discount=money(parsed.data.discountAmount),delivery=money(parsed.data.deliveryFee),tax=money(parsed.data.taxAmount);
    const total=money(subtotal-discount+delivery+tax);
    if(discount>subtotal||total<0)return res.status(400).json({error:"invalid_quotation_totals"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const enquiry=await tx.query<any>(`SELECT id,division_id,contact_name,contact_email FROM enquiries
          WHERE id=$1::uuid AND organisation_id=$2::uuid
          AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR SHARE`,
          [parsed.data.enquiryId,p.organisationId,scope(p).organisationWide,p.divisionIds,actor.rows[0].id]);
        if(!enquiry.rows[0])throw new Error("enquiry_not_found_or_forbidden");
        if(!enquiry.rows[0].contact_email)throw new Error("customer_email_required");
        const id=randomUUID(),quoteNumber="ARF-Q-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomUUID().slice(0,6).toUpperCase();
        const status=discount>0?"pending_approval":"draft";
        const inserted=await tx.query<any>(`INSERT INTO crm_quotations
          (id,organisation_id,enquiry_id,quote_number,customer_name,customer_email,currency,items,subtotal,
           discount_amount,delivery_fee,tax_amount,total_amount,notes,valid_until,status,created_by_user_id)
          VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15::date,$16,$17::uuid)
          RETURNING id,quote_number,status,total_amount`,
          [id,p.organisationId,parsed.data.enquiryId,quoteNumber,enquiry.rows[0].contact_name,enquiry.rows[0].contact_email,
           currency,JSON.stringify(items),subtotal,discount,delivery,tax,total,parsed.data.notes??null,parsed.data.validUntil??null,status,actor.rows[0].id]);
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.created','crm_quotation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id,randomUUID(),JSON.stringify({enquiryId:parsed.data.enquiryId,quoteNumber,status,currency,totalAmount:total,discountRequiresApproval:discount>0})]);
        return inserted.rows[0];
      });
      return res.status(201).json({quotation:{id:result.id,quoteNumber:result.quote_number,status:result.status,totalAmount:Number(result.total_amount)}});
    }catch(error){if(error instanceof Error&&error.message==="customer_email_required")return res.status(422).json({error:"customer_email_required"});if(error instanceof Error&&error.message==="enquiry_not_found_or_forbidden")return res.status(404).json({error:"enquiry_not_found_or_forbidden"});return res.status(503).json({error:"quotation_service_unavailable"});}
  });

  router.patch("/quotations/:quotationId", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    const parsed=CreateQuoteSchema.safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    if(!parsed.success)return res.status(400).json({error:"invalid_quotation"});
    const items=parsed.data.items.map(i=>({...i,lineTotal:money(i.quantity*i.unitPrice)}));
    const subtotal=money(items.reduce((sum,i)=>sum+i.lineTotal,0));
    const discount=money(parsed.data.discountAmount),delivery=money(parsed.data.deliveryFee),tax=money(parsed.data.taxAmount);
    const total=money(subtotal-discount+delivery+tax);
    if(discount>subtotal||total<0)return res.status(400).json({error:"invalid_quotation_totals"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const enquiry=await tx.query<any>(`SELECT id,division_id,contact_name,contact_email FROM enquiries
          WHERE id=$1::uuid AND organisation_id=$2::uuid
          AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR SHARE`,
          [parsed.data.enquiryId,p.organisationId,scope(p).organisationWide,p.divisionIds,actor.rows[0].id]);
        if(!enquiry.rows[0])throw new Error("enquiry_not_found_or_forbidden");
        if(!enquiry.rows[0].contact_email)throw new Error("customer_email_required");
        const status=discount>0?"pending_approval":"draft";
        const saved=await tx.query<any>(`UPDATE crm_quotations SET enquiry_id=$3::uuid,customer_name=$4,customer_email=$5,
          currency=$6,items=$7::jsonb,subtotal=$8,discount_amount=$9,delivery_fee=$10,tax_amount=$11,total_amount=$12,
          notes=$13,valid_until=$14::date,status=$15,approved_by_user_id=NULL,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid AND status IN ('draft','pending_approval','approved')
          RETURNING id,quote_number,status,total_amount`,
          [id.data,p.organisationId,parsed.data.enquiryId,enquiry.rows[0].contact_name,enquiry.rows[0].contact_email,
           parsed.data.currency.toUpperCase(),JSON.stringify(items),subtotal,discount,delivery,tax,total,
           parsed.data.notes??null,parsed.data.validUntil??null,status]);
        if(!saved.rows[0])return null;
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.updated','crm_quotation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({quoteNumber:saved.rows[0].quote_number,status,discountRequiresApproval:discount>0})]);
        return saved.rows[0];
      });
      if(!result)return res.status(409).json({error:"quotation_not_editable"});
      return res.json({quotation:{id:result.id,quoteNumber:result.quote_number,status:result.status,totalAmount:Number(result.total_amount)}});
    }catch(error){return res.status(409).json({error:error instanceof Error&&error.message==="customer_email_required"?"customer_email_required":"quotation_update_conflict_or_forbidden"});}
  });

  router.post("/quotations/:quotationId/approve", requireAnyRole("super_admin","executive"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const q=await tx.query<any>(`UPDATE crm_quotations SET status='approved',approved_by_user_id=$3::uuid,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid AND status='pending_approval'
          RETURNING id,quote_number`,[id.data,p.organisationId,actor.rows[0].id]);
        if(!q.rows[0])return null;
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.approved','crm_quotation',$4,'success',$5,'{}'::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID()]);
        return q.rows[0];
      });
      if(!result)return res.status(404).json({error:"pending_quotation_not_found"});
      return res.json({quotation:{id:result.id,quoteNumber:result.quote_number,status:"approved"}});
    }catch{return res.status(409).json({error:"quotation_approval_conflict"});}
  });

  router.post("/quotations/:quotationId/reject", requireAnyRole("super_admin","executive"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    const note=z.string().trim().max(1000).nullable().optional().safeParse(req.body?.note);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    if(!note.success)return res.status(400).json({error:"invalid_decision_note"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const q=await tx.query<any>(`UPDATE crm_quotations SET status='rejected',notes=CASE WHEN $3::text IS NULL THEN notes ELSE COALESCE(notes||E'\\n','')||'Management decision: '||$3 END,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid AND status='pending_approval'
          RETURNING id,quote_number`,[id.data,p.organisationId, note.data??null]);
        if(!q.rows[0])return null;
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.rejected','crm_quotation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({quoteNumber:q.rows[0].quote_number,decisionNote:note.data??null})]);
        return q.rows[0];
      });
      if(!result)return res.status(404).json({error:"pending_quotation_not_found"});
      return res.json({quotation:{id:result.id,quoteNumber:result.quote_number,status:"rejected"}});
    }catch{return res.status(409).json({error:"quotation_rejection_conflict"});}
  });

  router.post("/quotations/:quotationId/revisions", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const original=await tx.query<any>(`SELECT q.* FROM crm_quotations q
          WHERE q.id=$1::uuid AND q.organisation_id=$2::uuid
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid))
          FOR SHARE`,[id.data,p.organisationId,scope(p).organisationWide,p.divisionIds,actor.rows[0].id]);
        const q=original.rows[0];if(!q)return null;
        if(!["sent","accepted","rejected"].includes(q.status))throw new Error("quotation_not_eligible_for_revision");
        const newId=randomUUID(),quoteNumber="ARF-Q-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomUUID().slice(0,6).toUpperCase();
        const discount=Number(q.discount_amount),status=discount>0?"pending_approval":"draft";
        const inserted=await tx.query<any>(`INSERT INTO crm_quotations
          (id,organisation_id,enquiry_id,parent_quotation_id,quote_number,customer_name,customer_email,currency,items,subtotal,
           discount_amount,delivery_fee,tax_amount,total_amount,notes,valid_until,status,created_by_user_id)
          VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16::date,$17,$18::uuid)
          RETURNING id,quote_number,status,total_amount`,
          [newId,p.organisationId,q.enquiry_id,q.id,quoteNumber,q.customer_name,q.customer_email,q.currency,q.items,
           q.subtotal,q.discount_amount,q.delivery_fee,q.tax_amount,q.total_amount,q.notes,q.valid_until,status,actor.rows[0].id]);
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.revision_created','crm_quotation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,newId,randomUUID(),JSON.stringify({quoteNumber,parentQuotationId:q.id,parentQuoteNumber:q.quote_number})]);
        return inserted.rows[0];
      });
      if(!result)return res.status(404).json({error:"quotation_not_found_or_forbidden"});
      return res.status(201).json({quotation:{id:result.id,quoteNumber:result.quote_number,status:result.status,totalAmount:Number(result.total_amount),parentQuotationId:id.data}});
    }catch(error){if(error instanceof Error&&error.message==="quotation_not_eligible_for_revision")return res.status(409).json({error:"quotation_not_eligible_for_revision"});return res.status(409).json({error:"quotation_revision_creation_failed"});}
  });

  router.post("/quotations/:quotationId/customer-response", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    const parsed=z.object({response:z.enum(["accepted","declined","revision_requested"]),note:z.string().trim().max(2000).nullable().optional()}).safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    if(!parsed.success)return res.status(400).json({error:"invalid_customer_response"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const saved=await tx.query<any>(`UPDATE crm_quotations q SET customer_response_status=$3,
          customer_response_note=$4,customer_responded_at=now(),updated_at=now()
          WHERE q.id=$1::uuid AND q.organisation_id=$2::uuid AND q.status='sent'
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id AND
            ($5::boolean=true OR e.division_id=ANY($6::text[]) OR e.owner_user_id=$7::uuid))
          RETURNING q.id,q.quote_number,q.customer_response_status`,
          [id.data,p.organisationId,parsed.data.response,parsed.data.note??null,scope(p).organisationWide,p.divisionIds,actor.rows[0].id]);
        if(!saved.rows[0])return null;
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.customer_response_recorded','crm_quotation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({quoteNumber:saved.rows[0].quote_number,response:parsed.data.response,note:parsed.data.note??null})]);
        return saved.rows[0];
      });
      if(!result)return res.status(409).json({error:"quotation_not_sent_or_not_accessible"});
      return res.json({quotation:{id:result.id,quoteNumber:result.quote_number,customerResponseStatus:result.customer_response_status}});
    }catch{return res.status(409).json({error:"customer_response_recording_failed"});}
  });

  router.post("/quotations/:quotationId/send", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    if(!mailer)return res.status(503).json({error:"quotation_email_not_configured"});
    const id=z.string().uuid().safeParse(req.params.quotationId);if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    try{
      const found=await db.query<any>(`SELECT q.* FROM crm_quotations q JOIN organisation_memberships m ON m.organisation_id=q.organisation_id
        JOIN platform_users u ON u.id=m.user_id AND u.is_active=true WHERE q.id=$1::uuid AND q.organisation_id=$2::uuid
        AND u.identity_subject=$3 AND m.membership_status='active'
        AND ($4::boolean=true OR EXISTS(SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id AND (e.division_id=ANY($5::text[]) OR e.owner_user_id=u.id)))`,
        [id.data,p.organisationId,p.subject,scope(p).organisationWide,p.divisionIds]);
      const r=found.rows[0];if(!r)return res.status(404).json({error:"quotation_not_found"});
      if(!["approved","draft"].includes(r.status))return res.status(409).json({error:"quotation_not_ready_to_send"});
      if(r.valid_until && new Date(String(r.valid_until)).getTime() < new Date().setHours(0,0,0,0))return res.status(409).json({error:"quotation_expired"});
      if(r.status==="draft"&&Number(r.discount_amount)>0)return res.status(409).json({error:"discount_approval_required"});
      const items=(r.items as Array<any>).map(i=>({...i,lineTotal:Number(i.lineTotal)}));
      const message:QuoteMail={to:r.customer_email,quoteNumber:r.quote_number,customerName:r.customer_name,currency:r.currency,
        items,subtotal:Number(r.subtotal),discountAmount:Number(r.discount_amount),deliveryFee:Number(r.delivery_fee),
        taxAmount:Number(r.tax_amount),totalAmount:Number(r.total_amount),notes:r.notes,validUntil:r.valid_until?String(r.valid_until).slice(0,10):null};
      const providerMessageId=await mailer.send(message);
      await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2 AND u.is_active=true AND m.membership_status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        await tx.query(`UPDATE crm_quotations SET status='sent',sent_at=now(),updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid AND status IN ('approved','draft')`,[id.data,p.organisationId]);
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.quotation.email_sent','crm_quotation',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({quoteNumber:r.quote_number,providerMessageId})]);
      });
      return res.json({sent:true,quoteNumber:r.quote_number});
    }catch{return res.status(502).json({error:"quotation_email_delivery_failed"});}
  });
  return router;
}
