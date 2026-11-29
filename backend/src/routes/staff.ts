import { Router, type Request, type Response, type NextFunction } from "express";
import { pool } from "../db";
import { requireRole, requireStaff } from "../middleware/requireStaff";

const router = Router();
router.use(requireStaff, requireRole("admin"));

router.get("/", async (request: Request, response: Response, next: NextFunction) => {
  if (!pool) return response.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Staff directory is unavailable." } });
  const limit = Math.min(Math.max(Number(request.query.limit) || 50, 1), 100);
  const offset = Math.max(Number(request.query.offset) || 0, 0);
  const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 120) : "";
  try {
    const result = await pool.query(
      `SELECT id, email, role, is_active, created_at, updated_at
       FROM staff_users
       WHERE ($1 = '' OR email ILIKE '%' || $1 || '%')
       ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [search, limit, offset],
    );
    response.json({ success: true, data: result.rows, pagination: { limit, offset } });
  } catch (error) { next(error); }
});

router.patch("/:id", async (request: Request, response: Response, next: NextFunction) => {
  if (!pool) return response.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Staff access is unavailable." } });
  const rawId = request.params.id;
  const id = typeof rawId === "string" ? rawId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return response.status(400).json({ success: false, error: { code: "INVALID_STAFF_ID", message: "A valid staff ID is required." } });
  }
  const body = request.body as { role?: unknown; isActive?: unknown };
  const hasRole = Object.prototype.hasOwnProperty.call(body, "role");
  const hasActive = Object.prototype.hasOwnProperty.call(body, "isActive");
  if (!hasRole && !hasActive) return response.status(400).json({ success: false, error: { code: "EMPTY_UPDATE", message: "Provide a role or active-state change." } });
  if (hasRole && !["admin", "staff", "viewer"].includes(String(body.role))) return response.status(400).json({ success: false, error: { code: "INVALID_ROLE", message: "Role must be admin, staff, or viewer." } });
  if (hasActive && typeof body.isActive !== "boolean") return response.status(400).json({ success: false, error: { code: "INVALID_ACTIVE_STATE", message: "isActive must be a boolean." } });
  if (id === request.staff!.id && ((hasRole && body.role !== "admin") || (hasActive && body.isActive === false))) {
    return response.status(409).json({ success: false, error: { code: "SELF_LOCKOUT_BLOCKED", message: "You cannot deactivate or demote your own administrator account." } });
  }
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    // Serialise staff privilege changes so two concurrent requests cannot remove the final active administrator.
    await client.query("LOCK TABLE staff_users IN SHARE ROW EXCLUSIVE MODE");
    const current = await client.query<{ id: string; email: string; role: string; is_active: boolean }>(
      "SELECT id, email, role, is_active FROM staff_users WHERE id = $1 FOR UPDATE", [id],
    );
    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return response.status(404).json({ success: false, error: { code: "STAFF_NOT_FOUND", message: "Staff account was not found." } });
    }
    const old = current.rows[0];
    const nextRole = hasRole ? String(body.role) : old.role;
    const nextActive = hasActive ? body.isActive as boolean : old.is_active;
    if (old.role === "admin" && old.is_active && (nextRole !== "admin" || !nextActive)) {
      const admins = await client.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM staff_users WHERE role = 'admin' AND is_active = TRUE",
      );
      if (admins.rows[0].count <= 1) {
        await client.query("ROLLBACK");
        return response.status(409).json({ success: false, error: { code: "LAST_ADMIN_REQUIRED", message: "At least one active administrator must remain." } });
      }
    }
    const updated = await client.query(
      `UPDATE staff_users SET role = $2, is_active = $3, updated_at = NOW()
       WHERE id = $1 RETURNING id, email, role, is_active, created_at, updated_at`,
      [id, nextRole, nextActive],
    );
    await client.query(
      `INSERT INTO audit_events (staff_user_id, event_type, resource_type, resource_id, metadata)
       VALUES ($1, 'staff.access_updated', 'staff_user', $2, $3::jsonb)`,
      [request.staff!.id, id, JSON.stringify({ previousRole: old.role, nextRole, previousActive: old.is_active, nextActive })],
    );
    await client.query("COMMIT");
    response.json({ success: true, data: updated.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally { client.release(); }
});

export default router;
