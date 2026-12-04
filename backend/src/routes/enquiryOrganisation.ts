import { Router } from "express";
import { pool } from "../db";
import { requireRole, requireStaff } from "../middleware/requireStaff";

const router = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
router.use(requireStaff);

router.patch("/:id/organisation", requireRole("admin", "staff"), async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const rawId = request.params.id;
  const enquiryId = typeof rawId === "string" ? rawId : "";
  const organisationId: unknown = request.body?.organisationId ?? null;
  if (!uuidPattern.test(enquiryId) || (organisationId !== null
      && (typeof organisationId !== "string" || !uuidPattern.test(organisationId)))) {
    response.status(400).json({ success: false, error: { code: "INVALID_REQUEST", message: "Provide a valid enquiry ID and organisation ID, or null to unlink." } });
    return;
  }
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    if (organisationId !== null) {
      const organisation = await client.query("SELECT 1 FROM organisations WHERE id = $1", [organisationId]);
      if (!organisation.rowCount) {
        await client.query("ROLLBACK");
        response.status(404).json({ success: false, error: { code: "ORGANISATION_NOT_FOUND", message: "Organisation not found." } });
        return;
      }
    }
    const updated = await client.query(
      "UPDATE enquiries SET organisation_id = $1, updated_at = NOW() WHERE id = $2 RETURNING id, organisation_id",
      [organisationId, enquiryId],
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      response.status(404).json({ success: false, error: { code: "ENQUIRY_NOT_FOUND", message: "Enquiry not found." } });
      return;
    }
    await client.query(
      "INSERT INTO audit_events (staff_user_id, event_type, resource_type, resource_id, metadata) VALUES ($1, 'enquiry.organisation_linked', 'enquiry', $2, jsonb_build_object('organisationId', $3::text))",
      [request.staff!.id, enquiryId, organisationId],
    );
    await client.query("COMMIT");
    response.json({ success: true, data: updated.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally { client.release(); }
});

export default router;
