import { z } from "zod";

export const EnquiryStatusSchema = z.enum(["new", "qualified", "proposal", "won", "lost", "closed"]);
export const EnquirySchema = z.object({
  id: z.string().uuid(),
  referenceCode: z.string().min(2).max(40),
  divisionId: z.string().min(1).max(160).nullable(),
  contactName: z.string().min(2).max(160),
  contactEmail: z.string().email().nullable(),
  contactPhone: z.string().max(40).nullable(),
  subject: z.string().min(2).max(240),
  source: z.string().max(80).nullable(),
  customerMessage: z.string().max(2000).default(""),
  urgency: z.enum(["urgent", "normal"]).default("normal"),
  purpose: z.enum(["booking", "discussion", "demo", "advice"]).default("discussion"),
  status: EnquiryStatusSchema,
  ownerUserId: z.string().uuid().nullable(),
  nextActionAt: z.string().datetime().nullable(),
});
export const CreateEnquirySchema = z.object({
  referenceCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
  divisionId: z.string().min(1).max(160).nullable().optional(),
  contactName: z.string().trim().min(2).max(160),
  contactEmail: z.string().trim().email().max(254).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  subject: z.string().trim().min(2).max(240),
  source: z.string().trim().max(80).nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  nextActionAt: z.string().datetime().nullable().optional(),
});
export const UpdateEnquirySchema = z.object({
  divisionId: z.string().min(1).max(160).nullable().optional(),
  contactName: z.string().trim().min(2).max(160).optional(),
  contactEmail: z.string().trim().email().max(254).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  subject: z.string().trim().min(2).max(240).optional(),
  source: z.string().trim().max(80).nullable().optional(),
  status: EnquiryStatusSchema.optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  nextActionAt: z.string().datetime().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: "empty_enquiry_update" });
export const EnquiryListSchema = z.array(EnquirySchema).max(200);

export type CreateEnquiry = z.infer<typeof CreateEnquirySchema>;
export type UpdateEnquiry = z.infer<typeof UpdateEnquirySchema>;
export interface CrmAccessScope {
  organisationId: string;
  actorSubject: string;
  divisionIds: readonly string[];
  organisationWide: boolean;
}
export interface CrmRepository {
  list(scope: CrmAccessScope, filters: { divisionId?: string; status?: z.infer<typeof EnquiryStatusSchema> }): Promise<unknown>;
  create(scope: CrmAccessScope, input: CreateEnquiry): Promise<unknown>;
  update(scope: CrmAccessScope, enquiryId: string, input: UpdateEnquiry): Promise<unknown>;
}

export const CrmAccountTypeSchema = z.enum(["company","government","nonprofit","individual","other"]);
export const CrmAccountStatusSchema = z.enum(["prospect","active","customer","inactive","archived"]);
export const CreateCrmAccountSchema = z.object({
  divisionId: z.string().min(1).max(160).nullable().optional(),
  accountType: CrmAccountTypeSchema.default("company"),
  legalName: z.string().trim().min(2).max(200),
  displayName: z.string().trim().max(200).nullable().optional(),
  website: z.string().url().max(500).nullable().optional(),
  industry: z.string().trim().max(120).nullable().optional(),
  source: z.string().trim().max(80).nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
});
export const CrmAccountSchema = z.object({
  id: z.string().uuid(), divisionId: z.string().nullable(), accountType: CrmAccountTypeSchema,
  legalName: z.string(), displayName: z.string().nullable(), website: z.string().nullable(),
  industry: z.string().nullable(), status: CrmAccountStatusSchema, source: z.string().nullable(),
  ownerUserId: z.string().uuid().nullable(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
});
export const CreateCrmContactSchema = z.object({
  accountId: z.string().uuid().nullable().optional(),
  firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().max(100).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  isPrimary: z.boolean().optional(), ownerUserId: z.string().uuid().nullable().optional(),
});
export const CrmContactSchema = z.object({
  id: z.string().uuid(), accountId: z.string().uuid().nullable(), firstName: z.string(),
  lastName: z.string().nullable(), jobTitle: z.string().nullable(), email: z.string().email().nullable(),
  phone: z.string().nullable(), isPrimary: z.boolean(), status: z.enum(["active","inactive"]),
  ownerUserId: z.string().uuid().nullable(), createdAt: z.string().datetime(),
});
export const CreateCrmActivitySchema = z.object({
  divisionId: z.string().min(1).max(160).nullable().optional(),
  enquiryId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(), contactId: z.string().uuid().nullable().optional(),
  activityType: z.enum(["call","email","meeting","note","task","status_change"]),
  subject: z.string().trim().min(2).max(200), description: z.string().max(4000).nullable().optional(),
  outcome: z.string().trim().max(500).nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
});
export const CrmActivitySchema = z.object({
  id: z.string().uuid(), divisionId: z.string().nullable(), enquiryId: z.string().uuid().nullable(), accountId: z.string().uuid().nullable(),
  contactId: z.string().uuid().nullable(), activityType: z.enum(["call","email","meeting","note","task","status_change"]),
  subject: z.string(), description: z.string().nullable(), outcome: z.string().nullable(),
  dueAt: z.string().datetime().nullable(), completedAt: z.string().datetime().nullable(),
  ownerUserId: z.string().uuid().nullable(), createdByUserId: z.string().uuid(), createdAt: z.string().datetime(),
});
export type CreateCrmAccount = z.infer<typeof CreateCrmAccountSchema>;
export type CreateCrmContact = z.infer<typeof CreateCrmContactSchema>;
export type CreateCrmActivity = z.infer<typeof CreateCrmActivitySchema>;

export const SupportPerformanceSchema=z.object({
 tickets:z.object({total:z.number().int().nonnegative(),open:z.number().int().nonnegative(),completed:z.number().int().nonnegative(),urgent:z.number().int().nonnegative(),averageAgeDays:z.number().nonnegative()}),
 satisfaction:z.object({responses:z.number().int().nonnegative(),averageRating:z.number().min(1).max(5).nullable(),fiveStar:z.number().int().nonnegative(),lowRatings:z.number().int().nonnegative()}),
 categories:z.array(z.object({category:z.string(),tickets:z.number().int().nonnegative(),averageRating:z.number().min(1).max(5).nullable()})).max(20),
 monthly:z.array(z.object({month:z.string(),tickets:z.number().int().nonnegative(),completed:z.number().int().nonnegative()})).max(12),
});
export const SupportFeedbackRatingSchema=z.number().int().min(1).max(5);
export const CreateSupportFeedbackSchema=z.object({rating:SupportFeedbackRatingSchema,category:z.enum(["staff_service","response_time","product_quality","delivery","resolution","overall","other"]).default("overall"),customerName:z.string().trim().min(2).max(160),comment:z.string().trim().max(3000).nullable().optional(),receivedAt:z.string().datetime().nullable().optional()});
export const SupportFeedbackSchema=z.object({id:z.string().uuid(),ticketId:z.string().uuid(),ticketNumber:z.string(),rating:SupportFeedbackRatingSchema,category:z.enum(["staff_service","response_time","product_quality","delivery","resolution","overall","other"]),customerName:z.string(),comment:z.string().nullable(),receivedAt:z.string().datetime(),recordedAt:z.string().datetime(),recordedByUserId:z.string().uuid()});
export type CreateSupportFeedback=z.infer<typeof CreateSupportFeedbackSchema>;
export const SupportCommunicationChannelSchema=z.enum(["email","phone","whatsapp","internal_note"]);
export const SupportCommunicationDirectionSchema=z.enum(["inbound","outbound","internal"]);
export const CreateSupportCommunicationSchema=z.object({
  channel:SupportCommunicationChannelSchema,
  direction:SupportCommunicationDirectionSchema,
  subject:z.string().trim().max(200).nullable().optional(),
  message:z.string().trim().min(1).max(5000),
  occurredAt:z.string().datetime().nullable().optional(),
}).refine(v=>(v.channel==="internal_note"&&v.direction==="internal")||(v.channel!=="internal_note"&&v.direction!=="internal"),{message:"communication_direction_mismatch"});
export const SupportCommunicationSchema=z.object({
  id:z.string().uuid(),ticketId:z.string().uuid(),channel:SupportCommunicationChannelSchema,
  direction:SupportCommunicationDirectionSchema,subject:z.string().nullable(),message:z.string(),
  occurredAt:z.string().datetime(),loggedAt:z.string().datetime(),loggedByUserId:z.string().uuid(),
});
export type CreateSupportCommunication=z.infer<typeof CreateSupportCommunicationSchema>;
export const SupportTicketStatusSchema = z.enum(["new","open","pending_customer","resolved","closed"]);
export const SupportTicketPrioritySchema = z.enum(["low","normal","high","urgent"]);
export const CreateSupportTicketSchema = z.object({
  divisionId:z.string().min(1).max(160).nullable().optional(),
  category:z.enum(["general","product","service","technical","billing","delivery","other"]),
  subject:z.string().trim().min(3).max(200),
  description:z.string().trim().min(5).max(4000),
  customerName:z.string().trim().min(2).max(160),
  customerEmail:z.string().trim().email().max(254).nullable().optional(),
  customerPhone:z.string().trim().max(40).nullable().optional(),
  priority:SupportTicketPrioritySchema.default("normal"),
  assignedToUserId:z.string().uuid().nullable().optional(),
}).refine(v=>!!v.customerEmail||!!v.customerPhone,{message:"customer_contact_required"});
export const UpdateSupportTicketSchema = z.object({
  status:SupportTicketStatusSchema.optional(),
  priority:SupportTicketPrioritySchema.optional(),
  assignedToUserId:z.string().uuid().nullable().optional(),
  resolution:z.string().trim().max(3000).nullable().optional(),
}).refine(v=>Object.keys(v).length>0,{message:"empty_support_ticket_update"});
export const SupportTicketSchema = z.object({
  id:z.string().uuid(),ticketNumber:z.string(),divisionId:z.string().nullable(),
  category:z.enum(["general","product","service","technical","billing","delivery","other"]),
  subject:z.string(),description:z.string(),customerName:z.string(),customerEmail:z.string().email().nullable(),
  customerPhone:z.string().nullable(),priority:SupportTicketPrioritySchema,status:SupportTicketStatusSchema,
  assignedToUserId:z.string().uuid().nullable(),resolution:z.string().nullable(),
  createdAt:z.string().datetime(),updatedAt:z.string().datetime(),
});
export type CreateSupportTicket = z.infer<typeof CreateSupportTicketSchema>;
export type UpdateSupportTicket = z.infer<typeof UpdateSupportTicketSchema>;
export interface CrmMasterRepository {
  listSupportTickets(scope: CrmAccessScope): Promise<unknown>;
  createSupportTicket(scope: CrmAccessScope, input: CreateSupportTicket): Promise<unknown>;
  updateSupportTicket(scope: CrmAccessScope, id: string, input: UpdateSupportTicket): Promise<unknown>;
  listSupportCommunications(scope: CrmAccessScope, ticketId: string): Promise<unknown>;
  createSupportCommunication(scope: CrmAccessScope, ticketId: string, input: CreateSupportCommunication): Promise<unknown>;
  listSupportFeedback(scope: CrmAccessScope): Promise<unknown>;
  getSupportPerformance(scope: CrmAccessScope): Promise<unknown>;
  createSupportFeedback(scope: CrmAccessScope, ticketId: string, input: CreateSupportFeedback): Promise<unknown>;
  listAccounts(scope: CrmAccessScope, divisionId?: string): Promise<unknown>;
  createAccount(scope: CrmAccessScope, input: CreateCrmAccount): Promise<unknown>;
  updateAccount(scope: CrmAccessScope, id: string, input: UpdateCrmAccount): Promise<unknown>;
  listContacts(scope: CrmAccessScope, accountId?: string): Promise<unknown>;
  createContact(scope: CrmAccessScope, input: CreateCrmContact): Promise<unknown>;
  updateContact(scope: CrmAccessScope, id: string, input: UpdateCrmContact): Promise<unknown>;
  findContactDuplicates(scope: CrmAccessScope, email?: string, phone?: string): Promise<unknown>;
  listActivities(scope: CrmAccessScope, accountId?: string, contactId?: string, filters?: { ownerUserId?: string; overdue?: boolean; divisionId?: string; enquiryId?: string }): Promise<unknown>;
  getActivitySummary(scope: CrmAccessScope, divisionId?: string): Promise<unknown>;
  listFollowUps(scope: CrmAccessScope, divisionId?: string, ownerUserId?: string): Promise<unknown>;
  createActivity(scope: CrmAccessScope, input: CreateCrmActivity): Promise<unknown>;
  updateActivity(scope: CrmAccessScope, id: string, input: UpdateCrmActivity): Promise<unknown>;
}

export const UpdateCrmAccountSchema = z.object({
  divisionId: z.string().min(1).max(160).nullable().optional(),
  accountType: CrmAccountTypeSchema.optional(),
  legalName: z.string().trim().min(2).max(200).optional(),
  displayName: z.string().trim().max(200).nullable().optional(),
  website: z.string().url().max(500).nullable().optional(),
  industry: z.string().trim().max(120).nullable().optional(),
  status: CrmAccountStatusSchema.optional(),
  source: z.string().trim().max(80).nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
}).refine(v => Object.keys(v).length > 0, { message: "empty_crm_account_update" });
export const UpdateCrmContactSchema = z.object({
  accountId: z.string().uuid().nullable().optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().max(100).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  isPrimary: z.boolean().optional(),
  status: z.enum(["active","inactive"]).optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
}).refine(v => Object.keys(v).length > 0, { message: "empty_crm_contact_update" });
export const UpdateCrmActivitySchema = z.object({
  completed: z.boolean().optional(),
  outcome: z.string().trim().max(500).nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
}).refine(v => Object.keys(v).length > 0, { message: "empty_crm_activity_update" });
export type UpdateCrmAccount = z.infer<typeof UpdateCrmAccountSchema>;
export type UpdateCrmContact = z.infer<typeof UpdateCrmContactSchema>;
export type UpdateCrmActivity = z.infer<typeof UpdateCrmActivitySchema>;
