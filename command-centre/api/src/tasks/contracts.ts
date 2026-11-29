import { z } from "zod";

export const TaskStatusSchema = z.enum(["todo", "in_progress", "blocked", "done", "cancelled"]);
export const TaskPrioritySchema = z.enum(["low", "normal", "high", "urgent"]);
export const TaskSchema = z.object({
  id: z.string().uuid(),
  divisionId: z.string().min(1).max(160),
  projectId: z.string().uuid().nullable(),
  title: z.string().min(2).max(180),
  description: z.string().max(5000).nullable(),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  assigneeUserId: z.string().uuid().nullable(),
  dueAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
});
export const CreateTaskSchema = z.object({
  divisionId: z.string().min(1).max(160),
  projectId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(5000).nullable().optional(),
  priority: TaskPrioritySchema.default("normal"),
  assigneeUserId: z.string().uuid().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
});
export const UpdateTaskSchema = z.object({
  status: TaskStatusSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  title: z.string().trim().min(2).max(180).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: "empty_task_update" });
export const TaskListSchema = z.array(TaskSchema).max(200);

export type CreateTask = z.infer<typeof CreateTaskSchema>;
export type UpdateTask = z.infer<typeof UpdateTaskSchema>;
export interface TaskAccessScope {
  organisationId: string;
  actorSubject: string;
  divisionIds: readonly string[];
  projectIds: readonly string[];
  organisationWide: boolean;
}
export interface TaskRepository {
  list(scope: TaskAccessScope, filters: { divisionId?: string; status?: z.infer<typeof TaskStatusSchema> }): Promise<unknown>;
  create(scope: TaskAccessScope, input: CreateTask): Promise<unknown>;
  update(scope: TaskAccessScope, taskId: string, input: UpdateTask): Promise<unknown>;
}
