import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

interface AuditDb {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
const FilterSchema = z.object({
  q: z.string().trim().max(160).optional(),
  outcome: z.enum(["success", "denied", "failure"]).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(10).max(100).default(25),
}).strict().superRefine((v, ctx) => {
  if (v.from && v.to && v.from > v.to) ctx.addIssue({ code: "custom", message: "invalid_date_range" });
});

export class PostgresAuditAdministrationRepository {
  constructor(private readonly db: AuditDb) {}

  async summary(organisationId: string, filters: { from?: string; to?: string }) {
    const conditions = ["ae.organisation_id = $1::uuid"];
    const values: unknown[] = [organisationId];
    if (filters.from) { values.push(filters.from); conditions.push("ae.occurred_at >= $"+values.length+"::date"); }
    if (filters.to) { values.push(filters.to); conditions.push("ae.occurred_at < ($"+values.length+"::date + interval '1 day')"); }
    const where = conditions.join(" AND ");
    const totals = await this.db.query<{ total_events: string; success_events: string; denied_events: string; failure_events: string; distinct_actors: string }>(
      "SELECT count(*)::text AS total_events, count(*) FILTER (WHERE ae.outcome='success')::text AS success_events, count(*) FILTER (WHERE ae.outcome='denied')::text AS denied_events, count(*) FILTER (WHERE ae.outcome='failure')::text AS failure_events, count(DISTINCT ae.actor_user_id) FILTER (WHERE ae.actor_user_id IS NOT NULL)::text AS distinct_actors FROM audit_events ae WHERE " + where,
      values,
    );
    const actors = await this.db.query(
      "SELECT pu.id::text AS actor_id, pu.display_name AS actor_name, pu.email AS actor_email, count(*)::text AS total_events, count(*) FILTER (WHERE ae.outcome='success')::text AS success_events, count(*) FILTER (WHERE ae.outcome='denied')::text AS denied_events, count(*) FILTER (WHERE ae.outcome='failure')::text AS failure_events, max(ae.occurred_at) AS last_activity_at FROM audit_events ae JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where + " GROUP BY pu.id, pu.display_name, pu.email ORDER BY count(*) DESC, max(ae.occurred_at) DESC LIMIT 100",
      values,
    );
    const row = totals.rows[0];
    return {
      range: { from: filters.from ?? null, to: filters.to ?? null },
      totals: {
        totalEvents: Number(row?.total_events ?? 0),
        successEvents: Number(row?.success_events ?? 0),
        deniedEvents: Number(row?.denied_events ?? 0),
        failureEvents: Number(row?.failure_events ?? 0),
        distinctActors: Number(row?.distinct_actors ?? 0),
      },
      actors: actors.rows,
    };
  }

  async listCustomerPolicyEvents(organisationId: string, filters: z.infer<typeof FilterSchema>) {
    const conditions = ["ae.organisation_id = $1::uuid", "(ae.action LIKE 'CUSTOMER_POLICY_%' OR ae.action = 'READ_CUSTOMER_POLICIES')", "ae.resource_type IN ('customer_policy','customer_policies')"];
    const values: unknown[] = [organisationId];
    const bind = (value: unknown): string => { values.push(value); return "$" + values.length; };
    if (filters.q) {
      const term = bind(filters.q);
      conditions.push("(ae.action ILIKE '%' || " + term + " || '%' OR COALESCE(pu.display_name,'') ILIKE '%' || " + term + " || '%' OR COALESCE(pu.email,'') ILIKE '%' || " + term + " || '%')");
    }
    if (filters.outcome) conditions.push("ae.outcome = " + bind(filters.outcome));
    if (filters.from) conditions.push("ae.occurred_at >= " + bind(filters.from) + "::date");
    if (filters.to) conditions.push("ae.occurred_at < (" + bind(filters.to) + "::date + interval '1 day')");
    const where = conditions.join(" AND ");
    const count = await this.db.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM audit_events ae LEFT JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where, values,
    );
    const total = Number(count.rows[0]?.total ?? 0);
    const limitParameter = bind(filters.limit), offsetParameter = bind((filters.page - 1) * filters.limit);
    const rows = await this.db.query(
      "SELECT ae.id::text AS id, ae.action, ae.resource_type, ae.outcome, ae.request_id, ae.metadata, ae.occurred_at, pu.display_name AS actor_name, pu.email AS actor_email FROM audit_events ae LEFT JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where + " ORDER BY ae.occurred_at DESC, ae.id DESC LIMIT " + limitParameter + " OFFSET " + offsetParameter,
      values,
    );
    return { events: rows.rows, pagination: { page: filters.page, limit: filters.limit, total, pages: Math.ceil(total / filters.limit) } };
  }

  async list(organisationId: string, filters: z.infer<typeof FilterSchema>) {
    const conditions = ["ae.organisation_id = $1::uuid"];
    const values: unknown[] = [organisationId];
    const bind = (value: unknown): string => {
      values.push(value);
      return "$" + values.length;
    };
    if (filters.q) {
      const searchTerms = Array.from({ length: 5 }, () => bind(filters.q));
      conditions.push(
        "(ae.action ILIKE '%' || " + searchTerms[0] + " || '%' OR " +
        "ae.resource_type ILIKE '%' || " + searchTerms[1] + " || '%' OR " +
        "COALESCE(pu.display_name,'') ILIKE '%' || " + searchTerms[2] + " || '%' OR " +
        "COALESCE(pu.email,'') ILIKE '%' || " + searchTerms[3] + " || '%' OR " +
        "COALESCE(ae.request_id,'') ILIKE '%' || " + searchTerms[4] + " || '%')",
      );
    }
    if (filters.outcome) conditions.push("ae.outcome = " + bind(filters.outcome));
    if (filters.from) conditions.push("ae.occurred_at >= " + bind(filters.from) + "::date");
    if (filters.to) conditions.push("ae.occurred_at < (" + bind(filters.to) + "::date + interval '1 day')");
    const where = conditions.join(" AND ");

    const count = await this.db.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM audit_events ae LEFT JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where,
      values,
    );
    const total = Number(count.rows[0]?.total ?? 0);
    const offset = (filters.page - 1) * filters.limit;
    const limitParameter = bind(filters.limit);
    const offsetParameter = bind(offset);
    const rows = await this.db.query(
      "SELECT ae.id::text AS id, ae.action, ae.resource_type, ae.resource_id, ae.outcome, ae.request_id, ae.ip_address::text AS ip_address, ae.user_agent, ae.metadata, ae.occurred_at, pu.display_name AS actor_name, pu.email AS actor_email FROM audit_events ae LEFT JOIN platform_users pu ON pu.id=ae.actor_user_id WHERE " + where + " ORDER BY ae.occurred_at DESC, ae.id DESC LIMIT " + limitParameter + " OFFSET " + offsetParameter,
      values,
    );
    return { events: rows.rows, pagination: { page: filters.page, limit: filters.limit, total, pages: Math.ceil(total / filters.limit) } };
  }
}

export function createAuditAdministrationRouter(repository: PostgresAuditAdministrationRepository) {
  const router = Router();
  router.get("/audit-summary", requireAnyRole("super_admin", "executive"), async (req: Request, res: Response) => {
    const parsed = z.object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }).strict().superRefine((v, ctx) => {
      if (v.from && v.to && v.from > v.to) ctx.addIssue({ code: "custom", message: "invalid_date_range" });
    }).safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: "invalid_audit_filters" }); return; }
    const organisationId = req.principal?.organisationId;
    if (!organisationId) { res.status(403).json({ error: "organisation_scope_required" }); return; }
    try { res.json(await repository.summary(organisationId, parsed.data)); }
    catch { res.status(503).json({ error: "audit_summary_temporarily_unavailable" }); }
  });
  router.get("/customer-policy-events", requireAnyRole("super_admin", "executive"), async (req: Request, res: Response) => {
    const parsed = FilterSchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: "invalid_audit_filters" }); return; }
    const organisationId = req.principal?.organisationId;
    if (!organisationId) { res.status(403).json({ error: "organisation_scope_required" }); return; }
    res.setHeader("Cache-Control", "no-store");
    try { res.json(await repository.listCustomerPolicyEvents(organisationId, parsed.data)); }
    catch { res.status(503).json({ error: "customer_policy_audit_temporarily_unavailable" }); }
  });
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
