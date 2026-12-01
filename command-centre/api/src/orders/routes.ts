import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";
import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";

const StatusSchema = z.enum(["confirmed","processing","fulfilled","cancelled"]);

export function createOrderRouter(db?: ApprovalDatabase) {
  const router = Router();
  const unavailable = (res: any) => res.status(503).json({ error: "order_data_source_not_configured" });
  const wide = (p: any) => p.roles.includes("super_admin") || p.roles.includes("executive");

  router.get("/orders", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async (req,res) => {
    const p=req.principal!;
    if(!db||!p.organisationId)return unavailable(res);
    try {
      const rows=await db.query<any>(`SELECT o.id,o.order_number,o.quotation_id,o.enquiry_id,o.customer_name,o.customer_email,
        o.currency,o.items,o.subtotal,o.discount_amount,o.delivery_fee,o.tax_amount,o.total_amount,o.notes,o.status,o.created_at,o.updated_at,q.quote_number
        FROM crm_orders o JOIN crm_quotations q ON q.id=o.quotation_id AND q.organisation_id=o.organisation_id
        JOIN organisation_memberships m ON m.organisation_id=o.organisation_id
        JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
        WHERE o.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=u.id))
        ORDER BY o.created_at DESC LIMIT 300`,[p.organisationId,p.subject,wide(p),p.divisionIds]);
      return res.json({orders:rows.rows.map((r:any)=>({
        id:r.id,orderNumber:r.order_number,quotationId:r.quotation_id,enquiryId:r.enquiry_id,quoteNumber:r.quote_number,
        customerName:r.customer_name,customerEmail:r.customer_email,currency:r.currency,items:r.items,
        subtotal:Number(r.subtotal),discountAmount:Number(r.discount_amount),deliveryFee:Number(r.delivery_fee),
        taxAmount:Number(r.tax_amount),totalAmount:Number(r.total_amount),notes:r.notes,status:r.status,
        createdAt:new Date(r.created_at).toISOString(),updatedAt:new Date(r.updated_at).toISOString()
      }))});
    } catch { return res.status(503).json({error:"orders_temporarily_unavailable"}); }
  });

  router.post("/quotations/:quotationId/convert-to-order", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;
    if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.quotationId);
    if(!id.success)return res.status(400).json({error:"invalid_quotation_id"});
    try {
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const quote=await tx.query<any>(`SELECT q.* FROM crm_quotations q WHERE q.id=$1::uuid AND q.organisation_id=$2::uuid
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=q.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid)) FOR UPDATE`,
          [id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        const q=quote.rows[0];
        if(!q)return {kind:"not_found" as const};
        const existing=await tx.query<any>(`SELECT id,order_number,status,total_amount FROM crm_orders
          WHERE organisation_id=$1::uuid AND quotation_id=$2::uuid`,[p.organisationId,q.id]);
        if(existing.rows[0])return {kind:"existing" as const,order:existing.rows[0]};
        if(q.customer_response_status!=="accepted"&&q.status!=="accepted")return {kind:"not_accepted" as const};
        const orderId=randomUUID(),orderNumber="ARF-ORD-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomUUID().slice(0,6).toUpperCase();
        const created=await tx.query<any>(`INSERT INTO crm_orders
          (id,organisation_id,quotation_id,enquiry_id,order_number,customer_name,customer_email,currency,items,
           subtotal,discount_amount,delivery_fee,tax_amount,total_amount,notes,created_by_user_id)
          VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16::uuid)
          RETURNING id,order_number,status,total_amount`,
          [orderId,p.organisationId,q.id,q.enquiry_id,orderNumber,q.customer_name,q.customer_email,q.currency,
           JSON.stringify(q.items),q.subtotal,q.discount_amount,q.delivery_fee,q.tax_amount,q.total_amount,q.notes,actor.rows[0].id]);
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.order.created_from_quotation','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,orderId,randomUUID(),JSON.stringify({orderNumber,quotationId:q.id,quoteNumber:q.quote_number})]);
        return {kind:"created" as const,order:created.rows[0]};
      });
      if(result.kind==="not_found")return res.status(404).json({error:"quotation_not_found_or_forbidden"});
      if(result.kind==="not_accepted")return res.status(409).json({error:"customer_acceptance_required"});
      return res.status(result.kind==="created"?201:200).json({created:result.kind==="created",
        order:{id:result.order.id,orderNumber:result.order.order_number,status:result.order.status,totalAmount:Number(result.order.total_amount)}});
    } catch { return res.status(409).json({error:"quotation_order_conversion_failed"}); }
  });

  router.get("/orders/:orderId/updates", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    try{
      const rows=await db.query<any>(`SELECT u.id,u.update_type,u.note,u.from_status,u.to_status,u.created_at,pu.display_name AS actor_name
        FROM crm_order_updates u JOIN crm_orders o ON o.id=u.order_id AND o.organisation_id=u.organisation_id
        JOIN organisation_memberships m ON m.organisation_id=u.organisation_id
        JOIN platform_users pu ON pu.id=u.actor_user_id
        JOIN platform_users active ON active.id=m.user_id AND active.is_active=true
        WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid AND active.identity_subject=$3 AND m.membership_status='active'
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id AND
            ($4::boolean=true OR e.division_id=ANY($5::text[]) OR e.owner_user_id=active.id))
        ORDER BY u.created_at DESC LIMIT 100`,[id.data,p.organisationId,p.subject,wide(p),p.divisionIds]);
      return res.json({updates:rows.rows.map((r:any)=>({id:r.id,type:r.update_type,note:r.note,fromStatus:r.from_status,toStatus:r.to_status,actorName:r.actor_name,createdAt:new Date(r.created_at).toISOString()}))});
    }catch{return res.status(503).json({error:"order_updates_temporarily_unavailable"});}
  });

  router.post("/orders/:orderId/updates", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId),body=z.object({note:z.string().trim().min(1).max(3000)}).safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_order_update"});
    try{
      const saved=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(`SELECT o.id FROM crm_orders o WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid)) FOR UPDATE`,
          [id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return null;
        const result=await tx.query<any>(`INSERT INTO crm_order_updates(id,organisation_id,order_id,actor_user_id,update_type,note)
          VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'note',$5) RETURNING id,created_at`,
          [randomUUID(),p.organisationId,id.data,actor.rows[0].id,body.data.note]);
        await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.note_added','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({noteLength:body.data.note.length})]);
        return result.rows[0];
      });
      if(!saved)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.status(201).json({update:{id:saved.id,createdAt:new Date(saved.created_at).toISOString()}});
    }catch{return res.status(409).json({error:"order_update_failed"});}
  });

  router.patch("/orders/:orderId/status", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;
    if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId),parsed=z.object({status:StatusSchema}).safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!parsed.success)return res.status(400).json({error:"invalid_order_status"});
    try {
      const updated=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const current=await tx.query<any>(`SELECT o.id,o.status,o.order_number FROM crm_orders o WHERE o.id=$1::uuid
          AND o.organisation_id=$2::uuid AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid)) FOR UPDATE`,
          [id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        const order=current.rows[0];if(!order)return null;
        const allowed:Record<string,string[]>={pending_confirmation:["confirmed","cancelled"],confirmed:["processing","cancelled"],processing:["fulfilled","cancelled"]};
        if(!allowed[order.status]?.includes(parsed.data.status))throw new Error("invalid_order_transition");
        const saved=await tx.query<any>(`UPDATE crm_orders SET status=$3,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid RETURNING id,order_number,status`,[id.data,p.organisationId,parsed.data.status]);
        await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.order.status_updated','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({orderNumber:order.order_number,from:order.status,to:parsed.data.status})]);
        await tx.query(`INSERT INTO crm_order_updates(id,organisation_id,order_id,actor_user_id,update_type,from_status,to_status)
          VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'status',$5,$6)`,
          [randomUUID(),p.organisationId,id.data,actor.rows[0].id,order.status,parsed.data.status]);
        return saved.rows[0];
      });
      if(!updated)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.json({order:{id:updated.id,orderNumber:updated.order_number,status:updated.status}});
    } catch(error) {
      if(error instanceof Error&&error.message==="invalid_order_transition")return res.status(409).json({error:"invalid_order_transition"});
      return res.status(409).json({error:"order_status_update_failed"});
    }
  });
  return router;
}
