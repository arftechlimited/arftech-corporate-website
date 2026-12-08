import { z } from "zod";

export const ProjectStatusSchema = z.enum(["draft", "planned", "active", "on_hold", "completed", "cancelled"]);
export const ProjectSchema = z.object({
  id: z.string().uuid(),
  referenceCode: z.string().min(1).max(40),
  divisionId: z.string().min(1).max(160),
  title: z.string().min(2).max(180),
  status: ProjectStatusSchema,
  ownerUserId: z.string().uuid().nullable(),
  startDate: z.string().date().nullable(),
  targetDate: z.string().date().nullable(),
});
export const CreateProjectSchema = z.object({
  referenceCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9-]+$/),
  divisionId: z.string().min(1).max(160),
  title: z.string().trim().min(2).max(180),
  status: z.enum(["draft", "planned", "active"]).default("draft"),
  ownerUserId: z.string().uuid().nullable().optional(),
  startDate: z.string().date().nullable().optional(),
  targetDate: z.string().date().nullable().optional(),
}).refine((value) => !value.startDate || !value.targetDate || value.targetDate >= value.startDate, {
  message: "target_date_before_start_date",
  path: ["targetDate"],
});
export const ProjectListSchema = z.array(ProjectSchema).max(200);

export type Project = z.infer<typeof ProjectSchema>;
export type CreateProject = z.infer<typeof CreateProjectSchema>;

export interface ProjectAccessScope {
  organisationId: string;
  actorSubject: string;
  divisionIds: readonly string[];
  projectIds: readonly string[];
  organisationWide: boolean;
}
export interface ProjectRepository {
  list(scope: ProjectAccessScope, divisionId?: string): Promise<unknown>;
  create(scope: ProjectAccessScope, input: CreateProject): Promise<unknown>;
}
