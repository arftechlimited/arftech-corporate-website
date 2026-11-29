import { Router } from "express";
import { requireAuthenticated, requireAnyRole } from "../security/authorization.js";
import {
  CreatePartnerSchema, UpdatePartnerSchema, PartnerListSchema, PartnerSchema, PartnerStatusSchema,
  CreateOpportunitySchema, UpdateOpportunitySchema, OpportunityListSchema, OpportunitySchema, OpportunityStageSchema,
  CreateProposalSchema, UpdateProposalSchema, ProposalListSchema, ProposalSchema,
  type PartnershipRepository,
} from "./contracts.js";

const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createPartnershipRouter(repository?: PartnershipRepository) {
  const router=Router();
  const scope=(p: NonNullable<Express.Request["principal"]>)=>({
    organisationId:p.organisationId!, actorSubject:p.subject, roles:p.roles,
    divisionIds:p.divisionIds, organisationWide:p.roles.includes("super_admin")||p.roles.includes("executive"),
  });
  const unavailable=(res:any)=>res.status(503).json({error:"partnership_data_source_not_configured"});
  router.get("/partnerships/partners",requireAuthenticated,async(req,res)=>{
    const p=req.principal!; if(!repository||!p.organisationId)return unavailable(res);
    const status=typeof req.query.status==="string"?PartnerStatusSchema.safeParse(req.query.status):undefined;
    if(status&&!status.success)return res.status(400).json({error:"invalid_partner_status"});
    try{return res.json({partners:PartnerListSchema.parse(await repository.listPartners(scope(p),{status:status?.success?status.data:undefined}))});}
    catch{return res.status(503).json({error:"partner_list_temporarily_unavailable"});}
  });
  router.post("/partnerships/partners",requireAnyRole("super_admin","executive","division_lead","project_manager"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreatePartnerSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_partner"});
    try{return res.status(201).json({partner:PartnerSchema.parse(await repository.createPartner(scope(p),parsed.data))});}
    catch{return res.status(409).json({error:"partner_creation_conflict_or_forbidden"});}
  });
  router.patch("/partnerships/partners/:id",requireAnyRole("super_admin","executive","division_lead","project_manager"),async(req,res)=>{
    const p=req.principal!,id=String(req.params.id);if(!idPattern.test(id))return res.status(400).json({error:"invalid_partner_id"});
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=UpdatePartnerSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_partner_update"});
    try{const item=await repository.updatePartner(scope(p),id,parsed.data);return item?res.json({partner:PartnerSchema.parse(item)}):res.status(404).json({error:"partner_not_found"});}
    catch{return res.status(503).json({error:"partner_update_temporarily_unavailable"});}
  });
  router.get("/partnerships/opportunities",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const stage=typeof req.query.stage==="string"?OpportunityStageSchema.safeParse(req.query.stage):undefined;
    if(stage&&!stage.success)return res.status(400).json({error:"invalid_opportunity_stage"});
    const divisionId=typeof req.query.divisionId==="string"?req.query.divisionId:undefined;
    if(divisionId&&!p.roles.some(r=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(divisionId))return res.status(403).json({error:"division_scope_denied"});
    try{return res.json({opportunities:OpportunityListSchema.parse(await repository.listOpportunities(scope(p),{divisionId,stage:stage?.success?stage.data:undefined}))});}
    catch{return res.status(503).json({error:"opportunity_list_temporarily_unavailable"});}
  });
  router.post("/partnerships/opportunities",requireAnyRole("super_admin","executive","division_lead","project_manager"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreateOpportunitySchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_opportunity"});
    if(!p.roles.some(r=>r==="super_admin"||r==="executive")&&!p.divisionIds.includes(parsed.data.divisionId))return res.status(403).json({error:"division_scope_denied"});
    try{return res.status(201).json({opportunity:OpportunitySchema.parse(await repository.createOpportunity(scope(p),parsed.data))});}
    catch{return res.status(409).json({error:"opportunity_creation_conflict_or_forbidden"});}
  });
  router.patch("/partnerships/opportunities/:id",requireAnyRole("super_admin","executive","division_lead","project_manager"),async(req,res)=>{
    const p=req.principal!,id=String(req.params.id);if(!idPattern.test(id))return res.status(400).json({error:"invalid_opportunity_id"});
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=UpdateOpportunitySchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_opportunity_update"});
    try{const item=await repository.updateOpportunity(scope(p),id,parsed.data);return item?res.json({opportunity:OpportunitySchema.parse(item)}):res.status(404).json({error:"opportunity_not_found"});}
    catch{return res.status(503).json({error:"opportunity_update_temporarily_unavailable"});}
  });
  router.get("/partnerships/proposals",requireAuthenticated,async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const opportunityId=typeof req.query.opportunityId==="string"?req.query.opportunityId:undefined;
    if(opportunityId&&!idPattern.test(opportunityId))return res.status(400).json({error:"invalid_opportunity_id"});
    try{return res.json({proposals:ProposalListSchema.parse(await repository.listProposals(scope(p),opportunityId))});}
    catch{return res.status(503).json({error:"proposal_list_temporarily_unavailable"});}
  });
  router.post("/partnerships/proposals",requireAnyRole("super_admin","executive","division_lead","project_manager"),async(req,res)=>{
    const p=req.principal!;if(!repository||!p.organisationId)return unavailable(res);
    const parsed=CreateProposalSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_proposal"});
    try{return res.status(201).json({proposal:ProposalSchema.parse(await repository.createProposal(scope(p),parsed.data))});}
    catch{return res.status(409).json({error:"proposal_creation_conflict_or_forbidden"});}
  });
  router.patch("/partnerships/proposals/:id",requireAnyRole("super_admin","executive","division_lead","project_manager"),async(req,res)=>{
    const p=req.principal!,id=String(req.params.id);if(!idPattern.test(id))return res.status(400).json({error:"invalid_proposal_id"});
    if(!repository||!p.organisationId)return unavailable(res);
    const parsed=UpdateProposalSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"invalid_proposal_update"});
    if(parsed.data.status==="approved"&&!p.roles.some(r=>r==="super_admin"||r==="executive"))return res.status(403).json({error:"proposal_approval_role_required"});
    try{const item=await repository.updateProposal(scope(p),id,parsed.data);return item?res.json({proposal:ProposalSchema.parse(item)}):res.status(404).json({error:"proposal_not_found_or_locked"});}
    catch{return res.status(503).json({error:"proposal_update_temporarily_unavailable"});}
  });
  return router;
}
