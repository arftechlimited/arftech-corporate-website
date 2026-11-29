import { Router } from "express";
import { pool } from "../db";
import { requireRole, requireStaff } from "../middleware/requireStaff";

const router = Router();
const enquiryStatuses = ["new", "assigned", "in_progress", "resolved", "closed", "spam"] as const;
router.use(requireStaff);

router.get("/overview", async (_request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  try {
    const [enquiries, projects] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'new')::int AS new,
        COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
        COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved
        FROM enquiries`),
      pool.query(`SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status IN ('received', 'reviewing', 'proposal_preparation', 'proposal_sent'))::int AS pipeline,
        COUNT(*) FILTER (WHERE status = 'in_delivery')::int AS in_delivery,
        COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
        FROM project_requests`),
    ]);
    response.json({ success: true, data: { enquiries: enquiries.rows[0], projects: projects.rows[0] } });
  } catch (error) { next(error); }
});

router.get("/enquiries", async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const status = typeof request.query.status === "string" ? request.query.status : undefined;
  if (status && !enquiryStatuses.some((allowed) => allowed === status)) {
    response.status(400).json({ success: false, error: { code: "INVALID_STATUS", message: "The requested status filter is invalid." } });
    return;
  }
  const rawLimit = Number(request.query.limit ?? 25);
  const rawOffset = Number(request.query.offset ?? 0);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 25;
  const offset = Number.isInteger(rawOffset) ? Math.max(rawOffset, 0) : 0;
  try {
    const result = await pool.query(
      `SELECT e.id, e.category, e.subject, e.message, e.status, e.created_at,
              c.full_name, c.email, c.phone
       FROM enquiries e JOIN contacts c ON c.id = e.contact_id
       WHERE ($1::text IS NULL OR e.status = $1)
       ORDER BY e.created_at DESC LIMIT $2 OFFSET $3`,
      [status ?? null, limit, offset],
    );
    response.json({ success: true, data: result.rows, pagination: { limit, offset, count: result.rowCount } });
  } catch (error) { next(error); }
});

router.patch("/enquiries/:id/status", requireRole("admin", "staff"), async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const rawId = request.params.id;
  const id = typeof rawId === "string" ? rawId : "";
  const status: unknown = request.body?.status;
  const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  if (!validId || typeof status !== "string" || !enquiryStatuses.some((allowed) => allowed === status)) {
    response.status(400).json({ success: false, error: { code: "INVALID_REQUEST", message: "Provide a valid enquiry ID and status." } });
    return;
  }
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    const updated = await client.query<{ id: string; status: string }>(
      "UPDATE enquiries SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status",
      [status, id],
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      response.status(404).json({ success: false, error: { code: "ENQUIRY_NOT_FOUND", message: "Enquiry not found." } });
      return;
    }
    await client.query(
      "INSERT INTO audit_events (staff_user_id, event_type, resource_type, resource_id, metadata) VALUES ($1, 'enquiry.status_updated', 'enquiry', $2, jsonb_build_object('status', $3::text))",
      [request.staff!.id, id, status],
    );
    await client.query("COMMIT");
    response.json({ success: true, data: updated.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally { client.release(); }
});

router.get("/audit", requireRole("admin"), async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The audit log is not available." } });
    return;
  }
  const rawLimit = Number(request.query.limit ?? 50);
  const rawOffset = Number(request.query.offset ?? 0);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
  const offset = Number.isInteger(rawOffset) ? Math.max(rawOffset, 0) : 0;
  const eventType = typeof request.query.eventType === "string" ? request.query.eventType.trim().slice(0, 80) : "";
  try {
    const result = await pool.query(
      `SELECT a.id, a.event_type, a.resource_type, a.resource_id, a.metadata, a.created_at,
              s.email AS actor_email, s.role AS actor_role
       FROM audit_events a
       JOIN staff_users s ON s.id = a.staff_user_id
       WHERE ($1::text = '' OR a.event_type = $1)
       ORDER BY a.created_at DESC LIMIT $2 OFFSET $3`,
      [eventType, limit, offset],
    );
    response.json({ success: true, data: result.rows, pagination: { limit, offset, count: result.rowCount } });
  } catch (error) { next(error); }
});

export default router;
