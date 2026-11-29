import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

interface AuditDb {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
const FilterSchema = z.object({
  q: z.string().trim().max(160).optional(),
  outcome: z.enum(["success", "denied", "failure"]).optional(),
  from: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).optional(),
  to: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(10).max(100).default(25),
}).strict().superRefine((v, ctx) => {
  if (v.from && v.to && v.from > v.to) ctx.addIssue({ code: "custom", message: "invalid_date_range" });
});

export class PostgresAuditAdministrationRepository {
  constructor(private readonly db: AuditDb) {}
  async list(organisationId: string, filters: z.infer<typeof FilterSchema>) {
    const conditions = ["ae.organisation_id = $1::uuid"];
    const values: unknown[] = [organisationId];
    const add = (sql: string, value: unknown) => { values.push(value); conditions.push(sql.replace("?", "$" + values.length)); };
    if (filters.q) add("(ae.action ILIKE '%' || ? || '%' OR ae.resource_type ILIKE '%' || ? || '%' OR COALESCE(pu.display_name,'') ILIKE '%' || ? || '%' OR COALESCE(pu.email,'') ILIKE '%' || ? || '%' OR COALESCE(ae.request_id,'') ILIKE '%' || ? || '%')", filters.q);
    // Each search placeholder must have its own bound value.
    if (filters.q) {
      const index = values.length;
      values.push(filters.q, filters.q, filters.q, filters.q);
      conditions[conditions.length - 1] = "(ae.action ILIKE '%' || $" + index + " || '%' OR ae.resource_type ILIKE '%' || $" + (index + 1) + " || '%' OR COALESCE(pu.display_name,'') ILIKE '%' || $" + (index + 2) + " || '%' OR COALESCE(pu.email,'') ILIKE '%' || $" + (index + 3) + " || '%' OR COALESCE(ae.request_id,'') ILIKE '%' || $" + (index + 4) + " || '%')";
    }
    if (filters.outcome) add("ae.outcome = ?", filters.outcome);
    if (filters.from) add("ae.occurred_at >= ?::date", filters.from);
    if (filters.to) add("ae.occurred_at < (?::date + interval '1 day')", filters.to);
    const where = conditions.join(" AND ");
    const count = await this.db.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM audit_events ae LEFT JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where,
      values,
    );
    const total = Number(count.rows[0]?.total ?? 0);
    const offset = (filters.page - 1) * filters.limit;
    const pageValues = [...values, filters.limit, offset];
    const rows = await this.db.query(
      "SELECT ae.id::text AS id, ae.action, ae.resource_type, ae.resource_id, ae.outcome, ae.request_id, ae.ip_address::text AS ip_address, ae.user_agent, ae.metadata, ae.occurred_at, pu.display_name AS actor_name, pu.email AS actor_email FROM audit_events ae LEFT JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where + " ORDER BY ae.occurred_at DESC, ae.id DESC LIMIT $" + (pageValues.length - 1) + " OFFSET $" + pageValues.length,
      pageValues,
    );
    return { events: rows.rows, pagination: { page: filters.page, limit: filters.limit, total, pages: Math.ceil(total / filters.limit) } };
  }
}

export function createAuditAdministrationRouter(repository: PostgresAuditAdministrationRepository) {
  const router = Router();
  router.get("/audit-events", requireAnyRole("super_admin", "executive"), async (req: Request, res: Response) => {
    const parsed = FilterSchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: "invalid_audit_filters" }); return; }
    const organisationId = req.principal?.organisationId;
    if (!organisationId) { res.status(403).json({ error: "organisation_scope_required" }); return; }
    try { res.json(await repository.list(organisationId, parsed.data)); }
    catch { res.status(503).json({ error: "audit_events_temporarily_unavailable" }); }
  });
  return router;
}
