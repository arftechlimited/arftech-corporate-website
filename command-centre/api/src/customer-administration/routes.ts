import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { AuditSink } from "../security/audit.js";
import { requireAnyRole } from "../security/authorization.js";

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const actions = new Set(["SUSPEND", "REACTIVATE", "FLAG_FRAUD", "CLEAR_FRAUD_FLAG", "DEACTIVATE", "REQUEST_PASSWORD_RESET"]);

export function createCustomerAdministrationRouter(options: {
  platformApiBaseUrl?: string;
  serviceSecret?: string;
  auditSink?: AuditSink;
  fetcher?: typeof fetch;
}) {
  const router = Router();
  const access = requireAnyRole("super_admin", "executive");

  async function upstream(path: string, init: RequestInit) {
    const base = options.platformApiBaseUrl?.trim();
    const secret = options.serviceSecret;
    if (!base || !secret || secret.length < 32 || !options.fetcher || !options.auditSink) {
      throw new Error("customer_admin_not_configured");
    }
    return options.fetcher(new URL(path, base), {
      ...init,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "x-arftech-customer-admin-secret": secret,
        ...(init.headers ?? {}),
      },
    });
  }

  router.get("/", access, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const limit = Number(typeof req.query.limit === "string" ? req.query.limit : "50");
    if (q.length > 100 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      res.status(400).json({ error: "invalid_customer_query" }); return;
    }
    try {
      const url = new URL("/api/internal/admin/customers", options.platformApiBaseUrl ?? "https://platform.internal");
      url.searchParams.set("limit", String(limit));
      if (q) url.searchParams.set("q", q);
      const response = await upstream(url.pathname + url.search, { method: "GET" });
      if (!response.ok) { res.status(502).json({ error: "customer_directory_unavailable" }); return; }
      const payload = await response.json() as { customers?: unknown[]; checkedAt?: string };
      if (!Array.isArray(payload.customers) || payload.customers.length > limit) {
        res.status(502).json({ error: "customer_directory_unavailable" }); return;
      }
      await options.auditSink!({
        id: randomUUID(), actorSubject: req.principal?.subject ?? null,
        organisationId: req.principal?.organisationId, action: "READ_CUSTOMER_DIRECTORY",
        resourceType: "customers", outcome: "success", requestId: req.auditRequestId ?? randomUUID(),
        ipAddress: req.ip ?? null, userAgent: req.get("user-agent")?.slice(0, 256) ?? null,
        occurredAt: new Date().toISOString(), metadata: { resultCount: payload.customers.length },
      });
      res.status(200).json(payload);
    } catch { res.status(503).json({ error: "customer_directory_unavailable" }); }
  });

  router.get("/:customerId", access, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const customerId = typeof req.params.customerId === "string" ? req.params.customerId : "";
    if (!idPattern.test(customerId)) { res.status(400).json({ error: "invalid_customer_id" }); return; }
    try {
      const response = await upstream("/api/internal/admin/customers/" + customerId, { method: "GET" });
      if (response.status === 404) { res.status(404).json({ error: "customer_not_found" }); return; }
      if (!response.ok) { res.status(502).json({ error: "customer_profile_unavailable" }); return; }
      const payload = await response.json() as { customer?: unknown; history?: unknown[] };
      if (!payload.customer || !Array.isArray(payload.history)) { res.status(502).json({ error: "customer_profile_unavailable" }); return; }
      await options.auditSink!({
        id: randomUUID(), actorSubject: req.principal?.subject ?? null,
        organisationId: req.principal?.organisationId, action: "READ_CUSTOMER_PROFILE",
        resourceType: "customer", outcome: "success", requestId: req.auditRequestId ?? randomUUID(),
        ipAddress: req.ip ?? null, userAgent: req.get("user-agent")?.slice(0, 256) ?? null,
        occurredAt: new Date().toISOString(), metadata: { customerId },
      });
      res.status(200).json(payload);
    } catch { res.status(503).json({ error: "customer_profile_unavailable" }); }
  });

  router.post("/:customerId/actions", access, async (req, res) => {
    const customerId = typeof req.params.customerId === "string" ? req.params.customerId : "";
    if (!idPattern.test(customerId)) { res.status(400).json({ error: "invalid_customer_id" }); return; }
    const action = typeof req.body?.action === "string" ? req.body.action : "";
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!actions.has(action) || reason.length < 5 || reason.length > 500) {
      res.status(400).json({ error: "invalid_customer_admin_action" }); return;
    }
    try {
      const response = await upstream("/api/internal/admin/customers/" + customerId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason, actor: req.principal!.subject }),
      });
      if (response.status === 404) { res.status(404).json({ error: "customer_not_found" }); return; }
      if (!response.ok) { res.status(502).json({ error: "customer_action_unavailable" }); return; }
      await options.auditSink!({
        id: randomUUID(), actorSubject: req.principal?.subject ?? null,
        organisationId: req.principal?.organisationId, action: "CUSTOMER_" + action,
        resourceType: "customer", outcome: "success", requestId: req.auditRequestId ?? randomUUID(),
        ipAddress: req.ip ?? null, userAgent: req.get("user-agent")?.slice(0, 256) ?? null,
        occurredAt: new Date().toISOString(), metadata: { customerId: req.params.customerId },
      });
      res.status(200).json(await response.json());
    } catch { res.status(503).json({ error: "customer_action_unavailable" }); }
  });
  return router;
}
