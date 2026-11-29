import { Router } from "express";
import { pool } from "../db";
import { requireRole, requireStaff } from "../middleware/requireStaff";

const router = Router();
const projectStatuses = ["received", "reviewing", "proposal_preparation", "proposal_sent", "approved", "in_delivery", "completed", "declined", "cancelled"] as const;
router.use(requireStaff);

router.get("/", async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const status = typeof request.query.status === "string" ? request.query.status : undefined;
  if (status && !projectStatuses.some((allowed) => allowed === status)) {
    response.status(400).json({ success: false, error: { code: "INVALID_STATUS", message: "The requested project status is invalid." } });
    return;
  }
  const rawLimit = Number(request.query.limit ?? 25);
  const rawOffset = Number(request.query.offset ?? 0);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 25;
  const offset = Number.isInteger(rawOffset) ? Math.max(rawOffset, 0) : 0;
  try {
    const result = await pool.query(
      `SELECT p.id, p.service_area, p.project_summary, p.estimated_budget_range,
              p.target_start_date, p.status, p.created_at, p.updated_at,
              e.subject, c.full_name, c.email
       FROM project_requests p
       JOIN enquiries e ON e.id = p.enquiry_id
       JOIN contacts c ON c.id = e.contact_id
       WHERE ($1::text IS NULL OR p.status = $1)
       ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,
      [status ?? null, limit, offset],
    );
    response.json({ success: true, data: result.rows, pagination: { limit, offset, count: result.rowCount } });
  } catch (error) { next(error); }
});

router.get("/:id/activity", async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const rawId = request.params.id;
  const id = typeof rawId === "string" ? rawId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    response.status(400).json({ success: false, error: { code: "INVALID_PROJECT_ID", message: "Provide a valid project ID." } });
    return;
  }
  try {
    const exists = await pool.query("SELECT 1 FROM project_requests WHERE id = $1", [id]);
    if (!exists.rowCount) {
      response.status(404).json({ success: false, error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } });
      return;
    }
    const activity = await pool.query(
      "SELECT id, actor_type, event_type, note, created_at FROM project_activity WHERE project_request_id = $1 ORDER BY created_at DESC LIMIT 100",
      [id],
    );
    response.json({ success: true, data: activity.rows });
  } catch (error) { next(error); }
});

router.patch("/:id/status", requireRole("admin", "staff"), async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const rawId = request.params.id;
  const id = typeof rawId === "string" ? rawId : "";
  const status: unknown = request.body?.status;
  const note: unknown = request.body?.note;
  const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  if (!validId || typeof status !== "string" || !projectStatuses.some((allowed) => allowed === status)
      || (note !== undefined && (typeof note !== "string" || note.length > 4000))) {
    response.status(400).json({ success: false, error: { code: "INVALID_REQUEST", message: "Provide a valid project ID, status, and optional note of up to 4,000 characters." } });
    return;
  }
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    const updated = await client.query<{ id: string; status: string }>(
      "UPDATE project_requests SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status",
      [status, id],
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      response.status(404).json({ success: false, error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } });
      return;
    }
    await client.query(
      "INSERT INTO project_activity (project_request_id, actor_type, event_type, note) VALUES ($1, 'staff', 'project.status_updated', $2)",
      [id, note ?? null],
    );
    await client.query(
      "INSERT INTO audit_events (staff_user_id, event_type, resource_type, resource_id, metadata) VALUES ($1, 'project.status_updated', 'project_request', $2, jsonb_build_object('status', $3::text))",
      [request.staff!.id, id, status],
    );
    await client.query("COMMIT");
    response.json({ success: true, data: updated.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally { client.release(); }
});

export default router;
