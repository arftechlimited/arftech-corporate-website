import { Router } from "express";
import { pool } from "../db";
import { requireRole, requireStaff } from "../middleware/requireStaff";

const router = Router();
const organisationTypes = ["business", "government", "nonprofit", "institution", "individual", "other"] as const;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
router.use(requireStaff);

router.get("/", async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const rawLimit = Number(request.query.limit ?? 25);
  const rawOffset = Number(request.query.offset ?? 0);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 25;
  const offset = Number.isInteger(rawOffset) ? Math.max(rawOffset, 0) : 0;
  const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 100) : "";
  try {
    const result = await pool.query(
      `SELECT o.id, o.name, o.organisation_type, o.website, o.created_at,
              COUNT(DISTINCT e.id)::int AS enquiry_count
       FROM organisations o
       LEFT JOIN enquiries e ON e.organisation_id = o.id
       WHERE ($1::text = '' OR o.name ILIKE '%' || $1 || '%')
       GROUP BY o.id
       ORDER BY o.created_at DESC LIMIT $2 OFFSET $3`,
      [search, limit, offset],
    );
    response.json({ success: true, data: result.rows, pagination: { limit, offset, count: result.rowCount } });
  } catch (error) { next(error); }
});

router.post("/", requireRole("admin", "staff"), async (request, response, next) => {
  if (!pool) {
    response.status(503).json({ success: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "The database is not configured." } });
    return;
  }
  const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
  const type: unknown = request.body?.organisationType ?? "other";
  const website = request.body?.website === undefined || request.body.website === null || request.body.website === ""
    ? null : request.body.website;
  if (name.length < 2 || name.length > 200 || typeof type !== "string"
      || !organisationTypes.some((allowed) => allowed === type)
      || (website !== null && (typeof website !== "string" || website.length > 500
        || !/^https:\/\//i.test(website)))) {
    response.status(400).json({ success: false, error: { code: "INVALID_ORGANISATION", message: "Provide a name, valid organisation type, and optional HTTPS website URL." } });
    return;
  }
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "INSERT INTO organisations (name, organisation_type, website) VALUES ($1, $2, $3) RETURNING id, name, organisation_type, website, created_at",
      [name, type, website],
    );
    await client.query(
      "INSERT INTO audit_events (staff_user_id, event_type, resource_type, resource_id, metadata) VALUES ($1, 'organisation.created', 'organisation', $2, jsonb_build_object('organisationType', $3::text))",
      [request.staff!.id, result.rows[0].id, type],
    );
    await client.query("COMMIT");
    response.status(201).json({ success: true, data: result.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally { client.release(); }
});

router.patch("/enquiries/:id/organisation", requireRole("admin", "staff"), async (request, response, next) => {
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
