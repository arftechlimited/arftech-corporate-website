import { z } from "zod";

const nonNegativeInteger = z.number().int().min(0);

export const ExecutiveOverviewSchema = z.object({
  generatedAt: z.string().datetime(),
  organisation: z.object({
    activeProjects: nonNegativeInteger,
    projectsAtRisk: nonNegativeInteger,
    openTasks: nonNegativeInteger,
    overdueTasks: nonNegativeInteger,
    openEnquiries: nonNegativeInteger,
    pendingApprovals: nonNegativeInteger,
  }),
  divisions: z.array(z.object({
    divisionId: z.string().min(1).max(160),
    activeProjects: nonNegativeInteger,
    openTasks: nonNegativeInteger,
    overdueTasks: nonNegativeInteger,
  })).max(8),
});

export type ExecutiveOverview = z.infer<typeof ExecutiveOverviewSchema>;

/** Implement only with a real, permission-scoped database repository. */
export interface ExecutiveOverviewProvider {
  getOverview(organisationId: string, actorSubject: string): Promise<unknown>;
}
