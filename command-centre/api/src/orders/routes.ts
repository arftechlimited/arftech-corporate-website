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

  const caseTypes=["return","complaint"] as const;
  const caseStatuses=["open","under_review","awaiting_customer","resolved","rejected"] as const;

  router.get("/orders/:orderId/cases", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    try{
      const rows=await db.query<any>(\`SELECT c.id,c.case_number,c.case_type,c.reason,c.description,c.status,c.resolution,c.created_at,c.updated_at,
        pu.display_name AS created_by_name
        FROM crm_order_cases c JOIN crm_orders o ON o.id=c.order_id AND o.organisation_id=c.organisation_id
        JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
        LEFT JOIN platform_users pu ON pu.id=c.created_by_user_id
        WHERE c.order_id=$1::uuid AND c.organisation_id=$2::uuid
          AND EXISTS(SELECT 1 FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
            WHERE u.identity_subject=$3 AND u.id=$4::uuid AND u.is_active=true AND m.organisation_id=$2::uuid AND m.membership_status='active')
          AND ($5::boolean=true OR e.division_id=ANY($6::text[]) OR e.owner_user_id=$4::uuid OR o.assigned_to_user_id=$4::uuid)
        ORDER BY c.created_at DESC LIMIT 100\`,
        [id.data,p.organisationId,p.subject,(await db.query<any>(\`SELECT id FROM platform_users WHERE identity_subject=$1 AND is_active=true LIMIT 1\`,[p.subject])).rows[0]?.id||"00000000-0000-0000-0000-000000000000",wide(p),p.divisionIds]);
      return res.json({cases:rows.rows.map((x:any)=>({id:x.id,caseNumber:x.case_number,type:x.case_type,reason:x.reason,description:x.description,status:x.status,resolution:x.resolution,createdByName:x.created_by_name,createdAt:new Date(x.created_at).toISOString(),updatedAt:new Date(x.updated_at).toISOString()}))});
    }catch{return res.status(503).json({error:"order_cases_temporarily_unavailable"});}
  });

  router.post("/orders/:orderId/cases", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const body=z.object({type:z.enum(caseTypes),reason:z.string().trim().min(2).max(160),description:z.string().trim().min(5).max(3000)}).strict().safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_order_case"});
    try{
      const saved=await db.transaction(async tx=>{
        const actor=await tx.query<any>(\`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE\`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(\`SELECT o.id,o.order_number FROM crm_orders o JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)
          FOR UPDATE OF o\`,[id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return null;
        const caseId=randomUUID(),caseNumber="ARF-CASE-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomUUID().slice(0,6).toUpperCase();
        const row=await tx.query<any>(\`INSERT INTO crm_order_cases(id,organisation_id,order_id,case_number,case_type,reason,description,created_by_user_id)
          VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::uuid)
          RETURNING id,case_number,case_type,reason,description,status,created_at,updated_at\`,
          [caseId,p.organisationId,id.data,caseNumber,body.data.type,body.data.reason,body.data.description,actor.rows[0].id]);
        await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.case_created','crm_order',$4,'success',$5,$6::jsonb)\`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({caseNumber,caseType:body.data.type,orderNumber:order.rows[0].order_number})]);
        return row.rows[0];
      });
      if(!saved)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.status(201).json({case:{id:saved.id,caseNumber:saved.case_number,type:saved.case_type,reason:saved.reason,description:saved.description,status:saved.status,createdAt:new Date(saved.created_at).toISOString()}});
    }catch{return res.status(409).json({error:"order_case_creation_failed"});}
  });

  router.patch("/orders/:orderId/cases/:caseId", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId),caseId=z.string().uuid().safeParse(req.params.caseId);
    const body=z.object({status:z.enum(caseStatuses),resolution:z.string().trim().max(3000).nullable().optional()}).strict().safeParse(req.body);
    if(!id.success||!caseId.success)return res.status(400).json({error:"invalid_order_case_id"});
    if(!body.success)return res.status(400).json({error:"invalid_order_case_update"});
    if(body.data.status==="resolved"&&!(body.data.resolution||"").trim())return res.status(400).json({error:"resolution_required"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(\`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE\`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const current=await tx.query<any>(\`SELECT c.id,c.status,o.order_number FROM crm_order_cases c
          JOIN crm_orders o ON o.id=c.order_id AND o.organisation_id=c.organisation_id
          JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE c.id=$1::uuid AND c.order_id=$2::uuid AND c.organisation_id=$3::uuid
          AND ($4::boolean=true OR e.division_id=ANY($5::text[]) OR e.owner_user_id=$6::uuid OR o.assigned_to_user_id=$6::uuid)
          FOR UPDATE OF c\`,[caseId.data,id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!current.rows[0])return null;
        const row=await tx.query<any>(\`UPDATE crm_order_cases SET status=$4,resolution=$5,updated_at=now()
          WHERE id=$1::uuid AND order_id=$2::uuid AND organisation_id=$3::uuid
          RETURNING id,case_number,status,resolution,updated_at\`,
          [caseId.data,id.data,p.organisationId,body.data.status,body.data.resolution??null]);
        await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.case_updated','crm_order',$4,'success',$5,$6::jsonb)\`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({caseNumber:row.rows[0].case_number,status:body.data.status,resolutionProvided:!!body.data.resolution})]);
        return row.rows[0];
      });
      if(!result)return res.status(404).json({error:"order_case_not_found_or_forbidden"});
      return res.json({case:{id:result.id,caseNumber:result.case_number,status:result.status,resolution:result.resolution,updatedAt:new Date(result.updated_at).toISOString()}});
    }catch{return res.status(409).json({error:"order_case_update_failed"});}
  });

  router.get("/orders", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async (req,res) => {
    const p=req.principal!;
    if(!db||!p.organisationId)return unavailable(res);
    try {
      const rows=await db.query<any>(`SELECT o.id,o.order_number,o.quotation_id,o.enquiry_id,o.customer_name,o.customer_email,
        o.currency,o.items,o.subtotal,o.discount_amount,o.delivery_fee,o.tax_amount,o.total_amount,o.notes,o.status,o.closed_at,o.closed_by_user_id,o.closure_note,o.assigned_to_user_id,o.fulfilment_checklist,o.delivery_recipient_name,o.delivery_phone,o.delivery_address,o.delivery_reference,o.delivery_instructions,o.dispatch_date,o.delivery_provider,o.driver_name,o.driver_phone,o.proof_of_delivery_reference,o.delivered_date,o.delivery_received_by,o.delivery_receiver_relationship,o.delivery_confirmation_note,o.delivery_confirmation_date,o.delivery_confirmation_time,o.created_at,o.updated_at,q.quote_number,assignee.display_name AS assignee_name
        FROM crm_orders o JOIN crm_quotations q ON q.id=o.quotation_id AND q.organisation_id=o.organisation_id LEFT JOIN platform_users assignee ON assignee.id=o.assigned_to_user_id
        JOIN organisation_memberships m ON m.organisation_id=o.organisation_id
        JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
        WHERE o.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
          AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=u.id OR o.assigned_to_user_id=u.id))
        ORDER BY o.created_at DESC LIMIT 300`,[p.organisationId,p.subject,wide(p),p.divisionIds]);
      return res.json({orders:rows.rows.map((r:any)=>({
        id:r.id,orderNumber:r.order_number,quotationId:r.quotation_id,enquiryId:r.enquiry_id,quoteNumber:r.quote_number,
        customerName:r.customer_name,customerEmail:r.customer_email,currency:r.currency,items:r.items,
        subtotal:Number(r.subtotal),discountAmount:Number(r.discount_amount),deliveryFee:Number(r.delivery_fee),
        taxAmount:Number(r.tax_amount),totalAmount:Number(r.total_amount),notes:r.notes,status:r.status,closedAt:r.closed_at?new Date(r.closed_at).toISOString():null,closedByUserId:r.closed_by_user_id,closureNote:r.closure_note,assignedToUserId:r.assigned_to_user_id,assignedToName:r.assignee_name,fulfilmentChecklist:r.fulfilment_checklist,deliveryRecipientName:r.delivery_recipient_name,deliveryPhone:r.delivery_phone,deliveryAddress:r.delivery_address,deliveryReference:r.delivery_reference,deliveryInstructions:r.delivery_instructions,dispatchDate:r.dispatch_date?new Date(r.dispatch_date).toISOString().slice(0,10):null,deliveryProvider:r.delivery_provider,driverName:r.driver_name,driverPhone:r.driver_phone,proofOfDeliveryReference:r.proof_of_delivery_reference,deliveredDate:r.delivered_date?new Date(r.delivered_date).toISOString().slice(0,10):null,deliveryReceivedBy:r.delivery_received_by,deliveryReceiverRelationship:r.delivery_receiver_relationship,deliveryConfirmationNote:r.delivery_confirmation_note,deliveryConfirmationDate:r.delivery_confirmation_date?new Date(r.delivery_confirmation_date).toISOString().slice(0,10):null,deliveryConfirmationTime:r.delivery_confirmation_time?String(r.delivery_confirmation_time).slice(0,5):null,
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
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)) FOR UPDATE`,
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

  router.get("/orders/assignees", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    try{
      const rows=await db.query<any>(`SELECT DISTINCT pu.id::text AS id,pu.display_name,pu.email
        FROM organisation_memberships m JOIN platform_users pu ON pu.id=m.user_id
        JOIN user_roles ur ON ur.user_id=pu.id
        WHERE m.organisation_id=$1::uuid AND m.membership_status='active' AND pu.is_active=true
          AND ur.role IN ('super_admin','executive','division_lead','project_manager','staff')
          AND (ur.role IN ('super_admin','executive') OR ur.division_id IS NULL OR ur.division_id=ANY($2::text[]))
        ORDER BY pu.display_name,pu.email LIMIT 250`,[p.organisationId,p.divisionIds]);
      return res.json({assignees:rows.rows.map((r:any)=>({id:r.id,name:r.display_name,email:r.email}))});
    }catch{return res.status(503).json({error:"order_assignees_temporarily_unavailable"});}
  });

  router.patch("/orders/:orderId/assignee", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId),body=z.object({assigneeUserId:z.string().uuid().nullable()}).safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_order_assignee"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(`SELECT o.id,o.assigned_to_user_id,e.division_id FROM crm_orders o
          JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid) FOR UPDATE OF o`,
          [id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return {kind:"not_found" as const};
        const targetId=body.data.assigneeUserId;
        if(targetId){
          const target=await tx.query<any>(`SELECT pu.id FROM platform_users pu
            JOIN organisation_memberships m ON m.user_id=pu.id AND m.organisation_id=$1::uuid AND m.membership_status='active'
            JOIN user_roles ur ON ur.user_id=pu.id
            WHERE pu.id=$2::uuid AND pu.is_active=true AND
              (ur.role IN ('super_admin','executive') OR (ur.role IN ('division_lead','project_manager','staff') AND
                (ur.division_id IS NULL OR ur.division_id=$3))) LIMIT 1`,
            [p.organisationId,targetId,order.rows[0].division_id]);
          if(!target.rows[0])return {kind:"invalid_assignee" as const};
        }
        await tx.query(`UPDATE crm_orders SET assigned_to_user_id=$3::uuid,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid`,[id.data,p.organisationId,targetId]);
        await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.assignee_changed','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({assignedToUserId:targetId})]);
        return {kind:"saved" as const,assigneeUserId:targetId};
      });
      if(result.kind==="not_found")return res.status(404).json({error:"order_not_found_or_forbidden"});
      if(result.kind==="invalid_assignee")return res.status(400).json({error:"assignee_not_active_or_in_order_division"});
      return res.json({assigneeUserId:result.assigneeUserId});
    }catch{return res.status(409).json({error:"order_assignee_update_failed"});}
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
            ($4::boolean=true OR e.division_id=ANY($5::text[]) OR e.owner_user_id=active.id OR o.assigned_to_user_id=active.id))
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

  router.patch("/orders/:orderId/delivery-details", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const body=z.object({
      recipientName:z.string().trim().max(160).nullable(),
      phone:z.string().trim().max(40).nullable(),
      address:z.string().trim().max(1000).nullable(),
      reference:z.string().trim().max(120).nullable(),
      instructions:z.string().trim().max(1000).nullable()
    }).strict().safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_delivery_details"});
    if(body.data.phone&&!/^[+0-9() .-]{7,40}$/.test(body.data.phone))return res.status(400).json({error:"invalid_delivery_phone"});
    if((body.data.recipientName||body.data.phone||body.data.address)&&!(body.data.recipientName&&body.data.phone&&body.data.address))
      return res.status(400).json({error:"delivery_recipient_phone_and_address_required_together"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(`SELECT o.id,e.division_id,e.owner_user_id,o.assigned_to_user_id FROM crm_orders o
          JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)
          FOR UPDATE OF o`,[id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return null;
        await tx.query(`UPDATE crm_orders SET delivery_recipient_name=$3,delivery_phone=$4,delivery_address=$5,
          delivery_reference=$6,delivery_instructions=$7,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid`,
          [id.data,p.organisationId,body.data.recipientName,body.data.phone,body.data.address,body.data.reference,body.data.instructions]);
        await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.delivery_details_updated','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({hasRecipient:!!body.data.recipientName,hasAddress:!!body.data.address,hasReference:!!body.data.reference})]);
        return body.data;
      });
      if(!result)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.json({deliveryDetails:result});
    }catch{return res.status(409).json({error:"order_delivery_details_update_failed"});}
  });

  router.patch("/orders/:orderId/dispatch-details", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
    const body=z.object({
      dispatchDate:date,deliveryProvider:z.string().trim().max(160).nullable(),
      driverName:z.string().trim().max(160).nullable(),driverPhone:z.string().trim().max(40).nullable(),
      proofOfDeliveryReference:z.string().trim().max(160).nullable(),deliveredDate:date
    }).strict().safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_dispatch_details"});
    if(body.data.driverPhone&&!/^[+0-9() .-]{7,40}$/.test(body.data.driverPhone))return res.status(400).json({error:"invalid_driver_phone"});
    if(body.data.deliveredDate&&!body.data.dispatchDate)return res.status(400).json({error:"dispatch_date_required_before_delivery_date"});
    if(body.data.deliveredDate&&body.data.dispatchDate&&body.data.deliveredDate<body.data.dispatchDate)return res.status(400).json({error:"delivery_date_before_dispatch_date"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(\`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE\`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(\`SELECT o.id,e.division_id,e.owner_user_id,o.assigned_to_user_id FROM crm_orders o
          JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)
          FOR UPDATE OF o\`,[id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return null;
        await tx.query(\`UPDATE crm_orders SET dispatch_date=$3::date,delivery_provider=$4,driver_name=$5,driver_phone=$6,
          proof_of_delivery_reference=$7,delivered_date=$8::date,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid\`,
          [id.data,p.organisationId,body.data.dispatchDate,body.data.deliveryProvider,body.data.driverName,body.data.driverPhone,body.data.proofOfDeliveryReference,body.data.deliveredDate]);
        await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.dispatch_details_updated','crm_order',$4,'success',$5,$6::jsonb)\`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({hasDispatchDate:!!body.data.dispatchDate,hasProvider:!!body.data.deliveryProvider,hasDriver:!!body.data.driverName,hasProofReference:!!body.data.proofOfDeliveryReference,hasDeliveredDate:!!body.data.deliveredDate})]);
        return body.data;
      });
      if(!result)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.json({dispatchDetails:result});
    }catch{return res.status(409).json({error:"order_dispatch_details_update_failed"});}
  });

  router.patch("/orders/:orderId/delivery-confirmation", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const body=z.object({
      receivedBy:z.string().trim().max(160).nullable(),
      relationship:z.string().trim().max(80).nullable(),
      confirmationDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      confirmationTime:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable(),
      note:z.string().trim().max(1000).nullable()
    }).strict().safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_delivery_confirmation"});
    const hasAny=!!(body.data.receivedBy||body.data.relationship||body.data.confirmationDate||body.data.confirmationTime);
    const complete=!!(body.data.receivedBy&&body.data.confirmationDate&&body.data.confirmationTime);
    if(hasAny&&!complete)return res.status(400).json({error:"receiver_date_and_time_required_together"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(\`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE\`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(\`SELECT o.id,e.division_id,e.owner_user_id,o.assigned_to_user_id FROM crm_orders o
          JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)
          FOR UPDATE OF o\`,[id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return null;
        await tx.query(\`UPDATE crm_orders SET delivery_received_by=$3,delivery_receiver_relationship=$4,
          delivery_confirmation_note=$5,delivery_confirmation_date=$6::date,delivery_confirmation_time=$7::time,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid\`,
          [id.data,p.organisationId,body.data.receivedBy,body.data.relationship,body.data.note,body.data.confirmationDate,body.data.confirmationTime]);
        await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.delivery_confirmation_recorded','crm_order',$4,'success',$5,$6::jsonb)\`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({confirmed:complete,hasRelationship:!!body.data.relationship,hasNote:!!body.data.note})]);
        return body.data;
      });
      if(!result)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.json({deliveryConfirmation:result});
    }catch{return res.status(409).json({error:"order_delivery_confirmation_update_failed"});}
  });

  router.patch("/orders/:orderId/checklist", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const checklistSchema=z.object({
      preparation:z.boolean(),qualityCheck:z.boolean(),dispatch:z.boolean(),deliveryConfirmation:z.boolean()
    }).strict();
    const body=z.object({checklist:checklistSchema}).safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_fulfilment_checklist"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const order=await tx.query<any>(`SELECT o.id,o.fulfilment_checklist,e.division_id,e.owner_user_id,o.assigned_to_user_id
          FROM crm_orders o JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)
          FOR UPDATE OF o`,[id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        if(!order.rows[0])return null;
        await tx.query(`UPDATE crm_orders SET fulfilment_checklist=$3::jsonb,updated_at=now()
          WHERE id=$1::uuid AND organisation_id=$2::uuid`,
          [id.data,p.organisationId,JSON.stringify(body.data.checklist)]);
        await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.fulfilment_checklist_updated','crm_order',$4,'success',$5,$6::jsonb)`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({checklist:body.data.checklist})]);
        return body.data.checklist;
      });
      if(!result)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.json({fulfilmentChecklist:result});
    }catch{return res.status(409).json({error:"order_checklist_update_failed"});}
  });

  router.post("/orders/:orderId/close", requireAnyRole("super_admin","executive","division_lead","project_manager","staff"), async(req,res)=>{
    const p=req.principal!;if(!db||!p.organisationId)return unavailable(res);
    const id=z.string().uuid().safeParse(req.params.orderId);
    const body=z.object({closureNote:z.string().trim().max(1000).nullable().optional()}).strict().safeParse(req.body);
    if(!id.success)return res.status(400).json({error:"invalid_order_id"});
    if(!body.success)return res.status(400).json({error:"invalid_closure_note"});
    try{
      const result=await db.transaction(async tx=>{
        const actor=await tx.query<any>(\`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
          JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
          AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE\`,[p.organisationId,p.subject]);
        if(!actor.rows[0])throw new Error("active_membership_required");
        const q=await tx.query<any>(\`SELECT o.id,o.status,o.order_number,o.fulfilment_checklist,o.delivered_date,
          o.delivery_received_by,o.delivery_confirmation_date,o.delivery_confirmation_time
          FROM crm_orders o JOIN enquiries e ON e.id=o.enquiry_id AND e.organisation_id=o.organisation_id
          WHERE o.id=$1::uuid AND o.organisation_id=$2::uuid
          AND ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid OR o.assigned_to_user_id=$5::uuid)
          FOR UPDATE OF o\`,[id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        const order=q.rows[0];if(!order)return null;
        if(order.status!=="processing")throw new Error("order_must_be_processing");
        const c=order.fulfilment_checklist||{};
        if(!c.preparation||!c.qualityCheck||!c.dispatch||!c.deliveryConfirmation)throw new Error("fulfilment_checklist_incomplete");
        if(!order.delivered_date||!order.delivery_received_by||!order.delivery_confirmation_date||!order.delivery_confirmation_time)throw new Error("delivery_confirmation_incomplete");
        const saved=await tx.query<any>(\`UPDATE crm_orders SET status='fulfilled',closed_at=now(),closed_by_user_id=$3::uuid,
          closure_note=$4,updated_at=now() WHERE id=$1::uuid AND organisation_id=$2::uuid
          RETURNING id,order_number,status,closed_at\`,[id.data,p.organisationId,actor.rows[0].id,body.data.closureNote||null]);
        await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
          VALUES($1::uuid,$2::uuid,$3::uuid,'crm.order.closed','crm_order',$4,'success',$5,$6::jsonb)\`,
          [randomUUID(),p.organisationId,actor.rows[0].id,id.data,randomUUID(),JSON.stringify({orderNumber:order.order_number,closureNoteProvided:!!body.data.closureNote})]);
        return saved.rows[0];
      });
      if(!result)return res.status(404).json({error:"order_not_found_or_forbidden"});
      return res.json({order:result});
    }catch(error){
      const code=error instanceof Error?error.message:"order_closure_failed";
      const messages:Record<string,string>={order_must_be_processing:"Only processing orders can be closed.",fulfilment_checklist_incomplete:"Complete all four fulfilment checklist stages before closing this order.",delivery_confirmation_incomplete:"Record the delivered date and customer receiver, confirmation date and time before closing this order."};
      if(messages[code])return res.status(409).json({error:code,message:messages[code]});
      return res.status(409).json({error:"order_closure_failed"});
    }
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
        const current=await tx.query<any>(`SELECT o.id,o.status,o.order_number,o.fulfilment_checklist,o.delivered_date,o.delivery_received_by,o.delivery_confirmation_date,o.delivery_confirmation_time FROM crm_orders o WHERE o.id=$1::uuid
          AND o.organisation_id=$2::uuid AND EXISTS(SELECT 1 FROM enquiries e WHERE e.id=o.enquiry_id AND
            ($3::boolean=true OR e.division_id=ANY($4::text[]) OR e.owner_user_id=$5::uuid)) FOR UPDATE`,
          [id.data,p.organisationId,wide(p),p.divisionIds,actor.rows[0].id]);
        const order=current.rows[0];if(!order)return null;
        const allowed:Record<string,string[]>={pending_confirmation:["confirmed","cancelled"],confirmed:["processing","cancelled"],processing:["fulfilled","cancelled"]};
        if(parsed.data.status==="fulfilled")throw new Error("use_order_closure_workflow");if(!allowed[order.status]?.includes(parsed.data.status))throw new Error("invalid_order_transition");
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
