import { Router } from "express";
import { z } from "zod";
import { requireAuthenticated } from "../security/authorization.js";
import { MarkNotificationReadSchema, NotificationListSchema, NotificationSchema, NotificationEventTypeSchema, NotificationPreferencesSchema, UpdateNotificationPreferenceSchema, type NotificationRepository } from "./contracts.js";

export function createNotificationRouter(repository?: NotificationRepository) {
  const router = Router();
  router.get("/notifications/preferences", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!repository || !principal.organisationId) return res.status(503).json({ error: "notification_data_source_not_configured" });
    try {
      const preferences = NotificationPreferencesSchema.parse(await repository.listPreferences({
        organisationId: principal.organisationId, actorSubject: principal.subject,
      }));
      return res.json({ preferences });
    } catch {
      return res.status(503).json({ error: "notification_preferences_temporarily_unavailable" });
    }
  });

  router.put("/notifications/preferences/:eventType", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    const eventType = NotificationEventTypeSchema.safeParse(req.params.eventType);
    const input = UpdateNotificationPreferenceSchema.safeParse(req.body);
    if (!eventType.success || !input.success) return res.status(400).json({ error: "invalid_notification_preference" });
    if (!repository || !principal.organisationId) return res.status(503).json({ error: "notification_data_source_not_configured" });
    try {
      const preference = await repository.updatePreference({
        organisationId: principal.organisationId, actorSubject: principal.subject,
      }, eventType.data, input.data.inAppEnabled);
      if (!preference) return res.status(403).json({ error: "active_organisation_membership_required" });
      return res.json({ preference });
    } catch {
      return res.status(503).json({ error: "notification_preference_update_unavailable" });
    }
  });
  router.get("/notifications/unread-count", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!repository || !principal.organisationId) return res.status(503).json({ error: "notification_data_source_not_configured" });
    try {
      const count = await repository.unreadCount({ organisationId: principal.organisationId, actorSubject: principal.subject });
      return res.json({ unreadCount: count });
    } catch {
      return res.status(503).json({ error: "notifications_temporarily_unavailable" });
    }
  });

  router.get("/notifications", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!repository || !principal.organisationId) {
      return res.status(503).json({ error: "notification_data_source_not_configured" });
    }
    const unread = req.query.unreadOnly === undefined ? false : req.query.unreadOnly === "true";
    if (req.query.unreadOnly !== undefined && !["true", "false"].includes(String(req.query.unreadOnly))) {
      return res.status(400).json({ error: "invalid_unread_filter" });
    }
    try {
      const notifications = NotificationListSchema.parse(await repository.list({
        organisationId: principal.organisationId, actorSubject: principal.subject,
      }, unread));
      return res.json({ notifications, unreadOnly: unread });
    } catch {
      return res.status(503).json({ error: "notifications_temporarily_unavailable" });
    }
  });

  router.patch("/notifications/:notificationId/read", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    const id = z.string().uuid().safeParse(req.params.notificationId);
    const input = MarkNotificationReadSchema.safeParse(req.body);
    if (!id.success || !input.success) return res.status(400).json({ error: "invalid_notification_read_request" });
    if (!repository || !principal.organisationId) {
      return res.status(503).json({ error: "notification_data_source_not_configured" });
    }
    try {
      const notification = await repository.markRead({
        organisationId: principal.organisationId, actorSubject: principal.subject,
      }, id.data);
      if (!notification) return res.status(404).json({ error: "notification_not_found" });
      return res.json({ notification: NotificationSchema.parse(notification) });
    } catch {
      return res.status(503).json({ error: "notification_update_temporarily_unavailable" });
    }
  });
  return router;
}
