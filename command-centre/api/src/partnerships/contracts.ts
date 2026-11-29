import { z } from "zod";

export const PartnerTypeSchema = z.enum(["technology", "delivery", "channel", "strategic", "government", "academic", "funding", "other"]);
export const PartnerStatusSchema = z.enum(["prospect", "active", "paused", "former"]);
export const PartnerSchema = z.object({
  id: z.string().uuid(), name: z.string().min(2).max(180), partnerType: PartnerTypeSchema,
  status: PartnerStatusSchema, website: z.string().url().nullable(), contactName: z.string().nullable(),
  contactEmail: z.string().email().nullable(), contactPhone: z.string().nullable(),
  ownerUserId: z.string().uuid().nullable(), notes: z.string().nullable(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
export const CreatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(180), partnerType: PartnerTypeSchema,
  website: z.string().url().nullable().optional(), contactName: z.string().trim().min(2).max(160).nullable().optional(),
  contactEmail: z.string().trim().email().max(254).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(), notes: z.string().trim().max(3000).nullable().optional(),
}).strict();
export const UpdatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(), partnerType: PartnerTypeSchema.optional(),
  status: PartnerStatusSchema.optional(), website: z.string().url().nullable().optional(),
  contactName: z.string().trim().min(2).max(160).nullable().optional(),
  contactEmail: z.string().trim().email().max(254).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(), notes: z.string().trim().max(3000).nullable().optional(),
}).strict().refine(v => Object.keys(v).length > 0, { message: "empty_partner_update" });

export const OpportunityStageSchema = z.enum(["identified", "qualified", "engagement", "proposal", "negotiation", "won", "lost", "on_hold"]);
export const OpportunitySchema = z.object({
  id: z.string().uuid(), partnerId: z.string().uuid().nullable(), divisionId: z.string().min(1).max(160),
  referenceCode: z.string().min(2).max(40), title: z.string().min(3).max(200), description: z.string().nullable(),
  stage: OpportunityStageSchema, estimatedValue: z.string().regex(/^[0-9]{1,12}(\.[0-9]{1,2})?$/).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(), ownerUserId: z.string().uuid().nullable(),
  nextActionAt: z.string().datetime().nullable(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
export const CreateOpportunitySchema = z.object({
  partnerId: z.string().uuid().nullable().optional(), divisionId: z.string().min(1).max(160),
  referenceCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
  title: z.string().trim().min(3).max(200), description: z.string().trim().max(5000).nullable().optional(),
  estimatedValue: z.string().regex(/^[0-9]{1,12}(\.[0-9]{1,2})?$/).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(), ownerUserId: z.string().uuid().nullable().optional(),
  nextActionAt: z.string().datetime().nullable().optional(),
}).strict().refine(v => (v.estimatedValue == null) === (v.currency == null), { message: "value_and_currency_must_be_provided_together" });
export const UpdateOpportunitySchema = z.object({
  partnerId: z.string().uuid().nullable().optional(), title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(5000).nullable().optional(), stage: OpportunityStageSchema.optional(),
  estimatedValue: z.string().regex(/^[0-9]{1,12}(\.[0-9]{1,2})?$/).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(), ownerUserId: z.string().uuid().nullable().optional(),
  nextActionAt: z.string().datetime().nullable().optional(),
}).strict().refine(v => Object.keys(v).length > 0, { message: "empty_opportunity_update" });

export const ProposalStatusSchema = z.enum(["draft", "internal_review", "approved", "submitted", "accepted", "rejected", "withdrawn"]);
export const ProposalSchema = z.object({
  id: z.string().uuid(), opportunityId: z.string().uuid(), referenceCode: z.string().min(2).max(40),
  title: z.string().min(3).max(200), version: z.number().int().positive(), status: ProposalStatusSchema,
  summary: z.string().nullable(), documentUrl: z.string().url().nullable(), submittedAt: z.string().datetime().nullable(),
  createdByUserId: z.string().uuid(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
export const CreateProposalSchema = z.object({
  opportunityId: z.string().uuid(), referenceCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
  title: z.string().trim().min(3).max(200), version: z.number().int().min(1).max(99).optional(), summary: z.string().trim().max(5000).nullable().optional(),
  documentUrl: z.string().url().nullable().optional(),
}).strict();
export const UpdateProposalSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(), summary: z.string().trim().max(5000).nullable().optional(),
  documentUrl: z.string().url().nullable().optional(), status: ProposalStatusSchema.optional(),
}).strict().refine(v => Object.keys(v).length > 0, { message: "empty_proposal_update" });

export const PartnerListSchema = z.array(PartnerSchema).max(300);
export const OpportunityListSchema = z.array(OpportunitySchema).max(300);
export const ProposalListSchema = z.array(ProposalSchema).max(300);
export interface PartnershipScope {
  organisationId: string; actorSubject: string; roles: readonly string[];
  divisionIds: readonly string[]; organisationWide: boolean;
}
export interface PartnershipRepository {
  listPartners(scope: PartnershipScope, filters: { status?: z.infer<typeof PartnerStatusSchema> }): Promise<unknown>;
  createPartner(scope: PartnershipScope, input: z.infer<typeof CreatePartnerSchema>): Promise<unknown>;
  updatePartner(scope: PartnershipScope, id: string, input: z.infer<typeof UpdatePartnerSchema>): Promise<unknown>;
  listOpportunities(scope: PartnershipScope, filters: { divisionId?: string; stage?: z.infer<typeof OpportunityStageSchema> }): Promise<unknown>;
  createOpportunity(scope: PartnershipScope, input: z.infer<typeof CreateOpportunitySchema>): Promise<unknown>;
  updateOpportunity(scope: PartnershipScope, id: string, input: z.infer<typeof UpdateOpportunitySchema>): Promise<unknown>;
  listProposals(scope: PartnershipScope, opportunityId?: string): Promise<unknown>;
  createProposal(scope: PartnershipScope, input: z.infer<typeof CreateProposalSchema>): Promise<unknown>;
  updateProposal(scope: PartnershipScope, id: string, input: z.infer<typeof UpdateProposalSchema>): Promise<unknown>;
}
