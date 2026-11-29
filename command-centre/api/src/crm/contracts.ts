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
