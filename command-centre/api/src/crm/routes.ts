import { Router } from "express";
import { CreateSupportTicketSchema, UpdateSupportTicketSchema, SupportTicketSchema, CreateSupportCommunicationSchema, SupportCommunicationSchema, CreateSupportFeedbackSchema, SupportFeedbackSchema, SupportPerformanceSchema } from "./contracts.js";
import { z } from "zod";
import { requireAuthenticated, requireAnyRole } from "../security/authorization.js";
import {
  CreateCrmAccountSchema, CreateCrmContactSchema, CreateCrmActivitySchema,
  UpdateCrmAccountSchema, UpdateCrmContactSchema, UpdateCrmActivitySchema,
  CrmAccountSchema, CrmContactSchema, CrmActivitySchema,
  type CrmMasterRepository,
} from "./contracts.js";

export function createCrmMasterRouter(repository?: CrmMasterRepository) {
  const router=Router();
  const unavailable=(res:any)=>res.status(503).json({error:"crm_master_data_source_not_configured"});
  const scope=(p:any)=>({
    organisationId:p.organisationId,actorSubject:p.subject,divisionIds:p.divisionIds,
    organisationWide:p.roles.includes("super_admin")||p.roles.includes("executive"),
  });
  const uuid=z.string().uuid();
  router.get("/crm/support-performance",requireAuthenticated,async(req,res)=>{const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);try{return res.json({performance:SupportPerformanceSchema.parse(await repository.getSupportPerformance(scope(p)))});}catch{return res.status(503).json({error:"support_performance_unavailable"});}});
    router.get("/crm/support-feedback",requireAuthenticated,async(req,res)=>{const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);try{return res.json({feedback:z.array(SupportFeedbackSchema).max(300).parse(await repository.listSupportFeedback(scope(p)))});}catch{return res.status(503).json({error:"support_feedback_unavailable"});}});
  router.post("/crm/support-tickets/:ticketId/feedback",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);const id=uuid.safeParse(req.params.ticketId),parsed=CreateSupportFeedbackSchema.safeParse(req.body);if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_support_feedback"});try{const feedback=await repository.createSupportFeedback(scope(p),id.data,parsed.data);if(!feedback)return res.status(404).json({error:"support_ticket_not_found"});return res.status(201).json({feedback:SupportFeedbackSchema.parse(feedback)});}catch(error){const code=error instanceof Error?error.message:"";return res.status(409).json({error:code==="support_feedback_ticket_not_completed"?code:"support_feedback_already_recorded_or_conflict"});}});

  router.get("/crm/support-tickets",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    try{return res.json({tickets:z.array(SupportTicketSchema).max(200).parse(await repository.listSupportTickets(scope(p)))});}
    catch{return res.status(503).json({error:"support_tickets_unavailable"});}
  });
  router.post("/crm/support-tickets",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreateSupportTicketSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_support_ticket"});
    if(parsed.data.divisionId&&!p.roles.some(r=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(parsed.data.divisionId))return res.status(403).json({error:"division_scope_denied"});
    try{return res.status(201).json({ticket:SupportTicketSchema.parse(await repository.createSupportTicket(scope(p),parsed.data))});}
    catch(error){return res.status(409).json({error:error instanceof Error&&error.message==="division_scope_denied"?"division_scope_denied":"support_ticket_creation_conflict"});}
  });
  router.patch("/crm/support-tickets/:ticketId",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const id=uuid.safeParse(req.params.ticketId),parsed=UpdateSupportTicketSchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_support_ticket_update"});
    try{const ticket=await repository.updateSupportTicket(scope(p),id.data,parsed.data);if(!ticket)return res.status(404).json({error:"support_ticket_not_found"});
      return res.json({ticket:SupportTicketSchema.parse(ticket)});}
    catch(error){const code=error instanceof Error?error.message:"";return res.status(409).json({error:code==="support_ticket_resolution_required"?"support_ticket_resolution_required":code==="support_ticket_closed"?"support_ticket_closed":"support_ticket_update_conflict"});}
  });

  router.get("/crm/support-tickets/:ticketId/communications",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const id=uuid.safeParse(req.params.ticketId);if(!id.success)return res.status(400).json({error:"invalid_ticket_id"});
    try{return res.json({communications:z.array(SupportCommunicationSchema).max(200).parse(await repository.listSupportCommunications(scope(p),id.data))});}
    catch{return res.status(503).json({error:"support_communications_unavailable"});}
  });
  router.post("/crm/support-tickets/:ticketId/communications",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const id=uuid.safeParse(req.params.ticketId),parsed=CreateSupportCommunicationSchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_support_communication"});
    try{const communication=await repository.createSupportCommunication(scope(p),id.data,parsed.data);
      if(!communication)return res.status(404).json({error:"support_ticket_not_found"});
      return res.status(201).json({communication:SupportCommunicationSchema.parse(communication)});
    }catch{return res.status(409).json({error:"support_communication_creation_conflict"});}
  });

  router.get("/crm/accounts",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const divisionId=typeof req.query.divisionId==="string"?req.query.divisionId:undefined;
    if(divisionId&&!p.roles.some((r)=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(divisionId))
      return res.status(403).json({error:"division_scope_denied"});
    try{const accounts=z.array(CrmAccountSchema).max(200).parse(await repository.listAccounts(scope(p),divisionId));return res.json({accounts});}
    catch{return res.status(503).json({error:"crm_accounts_temporarily_unavailable"});}
  });
  router.post("/crm/accounts",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreateCrmAccountSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"invalid_crm_account"});
    if(parsed.data.divisionId&&!p.roles.some((r)=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(parsed.data.divisionId))
      return res.status(403).json({error:"division_scope_denied"});
    try{const account=CrmAccountSchema.parse(await repository.createAccount(scope(p),parsed.data));return res.status(201).json({account});}
    catch{return res.status(409).json({error:"crm_account_creation_conflict_or_forbidden"});}
  });
  router.get("/crm/contacts",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=req.query.accountId===undefined?undefined:uuid.safeParse(req.query.accountId);
    if(parsed&&!parsed.success)return res.status(400).json({error:"invalid_account_id"});
    try{const contacts=z.array(CrmContactSchema).max(200).parse(await repository.listContacts(scope(p),parsed?.success?parsed.data:undefined));return res.json({contacts});}
    catch{return res.status(503).json({error:"crm_contacts_temporarily_unavailable"});}
  });
  router.post("/crm/contacts",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreateCrmContactSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"invalid_crm_contact"});
    try{const contact=CrmContactSchema.parse(await repository.createContact(scope(p),parsed.data));return res.status(201).json({contact});}
    catch{return res.status(409).json({error:"crm_contact_creation_conflict_or_forbidden"});}
  });
  router.get("/crm/contacts/duplicates",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const email=typeof req.query.email==="string"?req.query.email:undefined;
    const phone=typeof req.query.phone==="string"?req.query.phone:undefined;
    if(!email&&!phone)return res.status(400).json({error:"email_or_phone_required"});
    try{return res.json({matches:await repository.findContactDuplicates(scope(p),email,phone)});}
    catch{return res.status(503).json({error:"crm_duplicate_lookup_unavailable"});}
  });
  router.get("/crm/activities",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const account=req.query.accountId===undefined?undefined:uuid.safeParse(req.query.accountId);
    const contact=req.query.contactId===undefined?undefined:uuid.safeParse(req.query.contactId);
    const enquiry=req.query.enquiryId===undefined?undefined:uuid.safeParse(req.query.enquiryId);
    const owner=req.query.ownerUserId===undefined?undefined:uuid.safeParse(req.query.ownerUserId);
    const overdue=req.query.overdue===undefined?false:req.query.overdue==="true";
    const divisionId=typeof req.query.divisionId==="string"?req.query.divisionId:undefined;
    if((account&&!account.success)||(contact&&!contact.success)||(enquiry&&!enquiry.success)||(owner&&!owner.success))return res.status(400).json({error:"invalid_activity_filter"});
    if(req.query.overdue!==undefined&&!["true","false"].includes(String(req.query.overdue)))return res.status(400).json({error:"invalid_overdue_filter"});
    if(divisionId&&!p.roles.some((r)=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(divisionId))return res.status(403).json({error:"division_scope_denied"});
    if(!account&&!contact&&!enquiry&&!owner&&!overdue&&!divisionId)return res.status(400).json({error:"activity_filter_required"});
    try{const activities=z.array(CrmActivitySchema).max(200).parse(await repository.listActivities(scope(p),account?.success?account.data:undefined,contact?.success?contact.data:undefined,{ownerUserId:owner?.success?owner.data:undefined,overdue,divisionId,enquiryId:enquiry?.success?enquiry.data:undefined}));return res.json({activities});}
    catch{return res.status(503).json({error:"crm_activity_timeline_unavailable"});}
  });
  router.get("/crm/follow-ups",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const divisionId=typeof req.query.divisionId==="string"?req.query.divisionId:undefined;
    const owner=req.query.ownerUserId===undefined?undefined:uuid.safeParse(req.query.ownerUserId);
    if(owner&&!owner.success)return res.status(400).json({error:"invalid_owner_user_id"});
    if(divisionId&&!p.roles.some((r)=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(divisionId))
      return res.status(403).json({error:"division_scope_denied"});
    try{
      const activities=z.array(CrmActivitySchema).max(100).parse(
        await repository.listFollowUps(scope(p),divisionId,owner?.success?owner.data:undefined));
      return res.json({activities,windowDays:7,ordering:"overdue_first_then_due_date"});
    }catch{return res.status(503).json({error:"crm_follow_ups_unavailable"});}
  });
  router.get("/crm/reports/activity-summary",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const divisionId=typeof req.query.divisionId==="string"?req.query.divisionId:undefined;
    if(divisionId&&!p.roles.some((r)=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(divisionId))
      return res.status(403).json({error:"division_scope_denied"});
    try{
      const summary=z.object({total:z.number().int().nonnegative(),open:z.number().int().nonnegative(),
        overdue:z.number().int().nonnegative(),completed:z.number().int().nonnegative(),
        dueNext7Days:z.number().int().nonnegative()}).parse(await repository.getActivitySummary(scope(p),divisionId));
      return res.json({summary});
    }catch{return res.status(503).json({error:"crm_activity_report_unavailable"});}
  });
  router.post("/crm/activities",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreateCrmActivitySchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"invalid_crm_activity"});
    if(parsed.data.divisionId&&!p.roles.some((r)=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(parsed.data.divisionId))
      return res.status(403).json({error:"division_scope_denied"});
    try{const activity=CrmActivitySchema.parse(await repository.createActivity(scope(p),parsed.data));return res.status(201).json({activity});}
    catch{return res.status(409).json({error:"crm_activity_creation_conflict_or_forbidden"});}
  });

  router.patch("/crm/accounts/:accountId",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!; if(!repository||!p.organisationId)return unavailable(res);
    const id=uuid.safeParse(req.params.accountId);const parsed=UpdateCrmAccountSchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_crm_account_update"});
    try{const account=await repository.updateAccount(scope(p),id.data,parsed.data);if(!account)return res.status(404).json({error:"crm_account_not_found"});return res.json({account:CrmAccountSchema.parse(account)});}
    catch{return res.status(409).json({error:"crm_account_update_conflict_or_forbidden"});}
  });
  router.patch("/crm/contacts/:contactId",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const id=uuid.safeParse(req.params.contactId);const parsed=UpdateCrmContactSchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_crm_contact_update"});
    try{const contact=await repository.updateContact(scope(p),id.data,parsed.data);if(!contact)return res.status(404).json({error:"crm_contact_not_found"});return res.json({contact:CrmContactSchema.parse(contact)});}
    catch{return res.status(409).json({error:"crm_contact_update_conflict_or_forbidden"});}
  });
  router.patch("/crm/activities/:activityId",requireAnyRole("super_admin","executive","division_lead","project_manager","staff"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const id=uuid.safeParse(req.params.activityId);const parsed=UpdateCrmActivitySchema.safeParse(req.body);
    if(!id.success||!parsed.success)return res.status(400).json({error:"invalid_crm_activity_update"});
    try{const activity=await repository.updateActivity(scope(p),id.data,parsed.data);if(!activity)return res.status(404).json({error:"crm_activity_not_found"});return res.json({activity:CrmActivitySchema.parse(activity)});}
    catch{return res.status(409).json({error:"crm_activity_update_conflict_or_forbidden"});}
  });
  return router;
}
