import { Router } from "express";
import { pool } from "../db";
import { requireRole, requireStaff } from "../middleware/requireStaff";

const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
router.use(requireStaff);

router.post("/", requireRole("admin", "staff"), async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const enquiryId = typeof request.body?.enquiryId === "string" ? request.body.enquiryId : "";
  const serviceArea = typeof request.body?.serviceArea === "string" ? request.body.serviceArea.trim() : "";
  const summary = typeof request.body?.projectSummary === "string" ? request.body.projectSummary.trim() : "";
  const budget = request.body?.estimatedBudgetRange ?? null;
  const targetDate = request.body?.targetStartDate ?? null;
  const validDate = targetDate === null || (typeof targetDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(targetDate) &&
    !Number.isNaN(Date.parse(targetDate + "T00:00:00Z")) &&
    new Date(targetDate + "T00:00:00Z").toISOString().slice(0, 10) === targetDate);
  if (!uuid.test(enquiryId) || serviceArea.length < 2 || serviceArea.length > 120 ||
      summary.length < 20 || summary.length > 12000 ||
      (budget !== null && (typeof budget !== "string" || budget.length > 80)) || !validDate) {
    response.status(400).json({ success: false, error: { code: "INVALID_PROJECT", message: "Provide a valid enquiry ID, service area, project summary, optional budget range, and ISO target date." } });
    return;
  }
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    const enquiry = await client.query("SELECT id FROM enquiries WHERE id = $1 FOR UPDATE", [enquiryId]);
    if (!enquiry.rowCount) {
      await client.query("ROLLBACK");
      response.status(404).json({ success: false, error: { code: "ENQUIRY_NOT_FOUND", message: "Enquiry not found." } });
      return;
    }
    const existing = await client.query("SELECT id FROM project_requests WHERE enquiry_id = $1", [enquiryId]);
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      response.status(409).json({ success: false, error: { code: "PROJECT_ALREADY_EXISTS", message: "A project already exists for this enquiry.", projectId: existing.rows[0].id } });
      return;
    }
    const created = await client.query(
      "INSERT INTO project_requests (enquiry_id, service_area, project_summary, estimated_budget_range, target_start_date) VALUES ($1, $2, $3, $4, $5) RETURNING id, status",
      [enquiryId, serviceArea, summary, budget, targetDate],
    );
    await client.query(
      "INSERT INTO project_activity (project_request_id, actor_type, event_type, note) VALUES ($1, 'staff', 'project.created_from_enquiry', $2)",
      [created.rows[0].id, "Project created from enquiry by authorised staff."],
    );
    await client.query(
      "INSERT INTO audit_events (staff_user_id, event_type, resource_type, resource_id, metadata) VALUES ($1, 'project.created', 'project_request', $2, jsonb_build_object('enquiryId', $3::text))",
      [request.staff!.id, created.rows[0].id, enquiryId],
    );
    await client.query("COMMIT");
    response.status(201).json({ success: true, data: created.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally { client.release(); }
});

export default router;
