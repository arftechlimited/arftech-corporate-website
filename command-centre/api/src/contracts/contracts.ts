import { z } from "zod";

const DateSchema=z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const IdSchema=z.string().uuid();
const MoneySchema=z.string().regex(/^[0-9]{1,12}([.][0-9]{1,2})?$/);
export const ContractStatusSchema=z.enum(["draft","under_review","approved_for_signature","executed","active","completed","terminated","expired"]);
export const ContractTypeSchema=z.enum(["partnership","service","supply","implementation","memorandum","other"]);
export const ContractSchema=z.object({
 id:IdSchema,opportunityId:IdSchema.nullable(),proposalId:IdSchema.nullable(),divisionId:z.string(),
 referenceCode:z.string(),counterpartyName:z.string(),title:z.string(),contractType:ContractTypeSchema,status:ContractStatusSchema,
 effectiveDate:DateSchema.nullable(),expiryDate:DateSchema.nullable(),renewalNoticeDays:z.number().int().min(0).max(365),
 currency:z.string().regex(/^[A-Z]{3}$/).nullable(),contractValue:MoneySchema.nullable(),documentUrl:z.string().url().nullable(),
 ownerUserId:IdSchema,createdAt:z.string().datetime(),updatedAt:z.string().datetime()
}).strict();
export const CreateContractSchema=z.object({
 opportunityId:IdSchema.nullable().optional(),proposalId:IdSchema.nullable().optional(),
 divisionId:z.string().min(1).max(160),referenceCode:z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
 counterpartyName:z.string().trim().min(2).max(180),title:z.string().trim().min(3).max(200),
 contractType:ContractTypeSchema,effectiveDate:DateSchema.nullable().optional(),expiryDate:DateSchema.nullable().optional(),
 renewalNoticeDays:z.number().int().min(0).max(365).optional(),currency:z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
 contractValue:MoneySchema.nullable().optional(),documentUrl:z.string().url().nullable().optional()
}).strict().refine(v=>(v.contractValue==null)===(v.currency==null),{message:"contract_value_and_currency_required_together"})
 .refine(v=>!v.effectiveDate||!v.expiryDate||v.expiryDate>=v.effectiveDate,{message:"expiry_before_effective_date"});
export const UpdateContractSchema=z.object({
 status:ContractStatusSchema.optional(),effectiveDate:DateSchema.nullable().optional(),expiryDate:DateSchema.nullable().optional(),
 renewalNoticeDays:z.number().int().min(0).max(365).optional(),documentUrl:z.string().url().nullable().optional()
}).strict().refine(v=>Object.keys(v).length>0,{message:"empty_contract_update"});
export const ObligationStatusSchema=z.enum(["open","in_progress","fulfilled","waived","overdue"]);
export const CreateObligationSchema=z.object({
 title:z.string().trim().min(3).max(200),description:z.string().trim().max(3000).nullable().optional(),
 responsibleParty:z.enum(["arftech","counterparty","joint"]),dueDate:DateSchema.nullable().optional(),
 ownerUserId:IdSchema.nullable().optional()
}).strict();
export const UpdateObligationSchema=z.object({
 status:ObligationStatusSchema.optional(),dueDate:DateSchema.nullable().optional(),
 evidenceUrl:z.string().url().nullable().optional(),ownerUserId:IdSchema.nullable().optional()
}).strict().refine(v=>Object.keys(v).length>0,{message:"empty_obligation_update"});
export const CreateMilestoneSchema=z.object({
 contractId:IdSchema.nullable().optional(),opportunityId:IdSchema.nullable().optional(),
 divisionId:z.string().min(1).max(160),referenceCode:z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
 title:z.string().trim().min(3).max(200),description:z.string().trim().max(3000).nullable().optional(),
 dueDate:DateSchema.nullable().optional(),ownerUserId:IdSchema.nullable().optional()
}).strict().refine(v=>!!v.contractId||!!v.opportunityId,{message:"contract_or_opportunity_required"});
export const UpdateMilestoneSchema=z.object({
 status:z.enum(["planned","in_progress","blocked","completed","cancelled"]).optional(),
 dueDate:DateSchema.nullable().optional(),description:z.string().trim().max(3000).nullable().optional(),
 ownerUserId:IdSchema.nullable().optional()
}).strict().refine(v=>Object.keys(v).length>0,{message:"empty_milestone_update"});
export interface ContractScope {organisationId:string;actorSubject:string;roles:readonly string[];divisionIds:readonly string[];organisationWide:boolean}
export const HandoverSchema=z.object({referenceCode:z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),title:z.string().trim().min(2).max(180),startDate:DateSchema.nullable().optional(),targetDate:DateSchema.nullable().optional()}).strict().refine(v=>!v.startDate||!v.targetDate||v.targetDate>=v.startDate,{message:"target_date_before_start_date"});\nexport interface ContractRepository {
 listContracts(scope:ContractScope):Promise<unknown>;
 createContract(scope:ContractScope,input:z.infer<typeof CreateContractSchema>):Promise<unknown>;
 updateContract(scope:ContractScope,id:string,input:z.infer<typeof UpdateContractSchema>):Promise<unknown>;
 listObligations(scope:ContractScope,contractId:string):Promise<unknown>;
 createObligation(scope:ContractScope,contractId:string,input:z.infer<typeof CreateObligationSchema>):Promise<unknown>;
 updateObligation(scope:ContractScope,id:string,input:z.infer<typeof UpdateObligationSchema>):Promise<unknown>;
 listMilestones(scope:ContractScope):Promise<unknown>;
 createMilestone(scope:ContractScope,input:z.infer<typeof CreateMilestoneSchema>):Promise<unknown>;
 updateMilestone(scope:ContractScope,id:string,input:z.infer<typeof UpdateMilestoneSchema>):Promise<unknown>;\n upcomingRenewals(scope:ContractScope,days:number):Promise<unknown>;\n handoverToProject(scope:ContractScope,contractId:string,input:z.infer<typeof HandoverSchema>):Promise<unknown>;
}
