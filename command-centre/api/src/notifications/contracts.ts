import { z } from "zod";

export const NotificationEventTypeSchema = z.enum([
  "crm_follow_up_due", "crm_assignment", "task_assignment", "approval_requested",
  "approval_decided", "project_update", "system_notice",
]);
export const NotificationSchema = z.object({
  id: z.string().uuid(),
  eventType: NotificationEventTypeSchema,
  title: z.string().min(1).max(160),
  body: z.string().min(1).max(1000),
  resourceType: z.string().nullable(),
  resourceId: z.string().uuid().nullable(),
  readAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});
export const NotificationListSchema = z.array(NotificationSchema).max(100);
export const MarkNotificationReadSchema = z.object({ read: z.literal(true) });
export type NotificationEventType = z.infer<typeof NotificationEventTypeSchema>;

export interface NotificationAccessScope {
  organisationId: string;
  actorSubject: string;
}
export interface CreateNotificationInput {
  recipientUserId: string;
  eventType: NotificationEventType;
  title: string;
  body: string;
  resourceType?: string | null;
  resourceId?: string | null;
  dedupeKey: string;
}
export const NotificationPreferenceSchema = z.object({
  eventType: NotificationEventTypeSchema,
  inAppEnabled: z.boolean(),
});
export const NotificationPreferencesSchema = z.array(NotificationPreferenceSchema).length(7);
export const UpdateNotificationPreferenceSchema = z.object({ inAppEnabled: z.boolean() });
export type NotificationPreference = z.infer<typeof NotificationPreferenceSchema>;
export interface NotificationRepository {
  listPreferences(scope: NotificationAccessScope): Promise<unknown>;
  updatePreference(scope: NotificationAccessScope, eventType: NotificationEventType, inAppEnabled: boolean): Promise<unknown | null>;
  create(organisationId: string, input: CreateNotificationInput): Promise<unknown>;
  unreadCount(scope: NotificationAccessScope): Promise<number>;
  list(scope: NotificationAccessScope, unreadOnly: boolean): Promise<unknown>;
  markRead(scope: NotificationAccessScope, notificationId: string): Promise<unknown | null>;
}
