import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { TokenVerifier } from "./security/principal.js";
import { requireAuthenticated, requireAnyRole } from "./security/authorization.js";
import { divisionsVisibleTo } from "./domain/divisions.js";
import { auditRequest, type AuditSink } from "./security/audit.js";
import { ExecutiveOverviewSchema, type ExecutiveOverviewProvider } from "./dashboard/overview.js";
import { CreateProjectSchema, ProjectListSchema, type ProjectRepository } from "./projects/contracts.js";

export function createApp(tokenVerifier?: TokenVerifier, auditSink?: AuditSink, overviewProvider?: ExecutiveOverviewProvider, projectRepository?: ProjectRepository) {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: false }));
  app.use(express.json({ limit: "100kb" }));
  app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }));
  app.use(auditRequest(auditSink));

  app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));

  // Until a real identity provider verifier is configured, protected routes fail closed.
  app.use("/api", async (req, res, next) => {
    const header = req.header("authorization");
    if (!tokenVerifier) {
      res.status(503).json({ error: "identity_provider_not_configured" });
      return;
    }
    const bearer = header?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!bearer) {
      res.status(401).json({ error: "invalid_authorization_header" });
      return;
    }
    try {
      req.principal = await tokenVerifier.verifyBearerToken(bearer);
      next();
    } catch {
      res.status(401).json({ error: "invalid_or_expired_token" });
    }
  });

  app.get("/api/divisions", requireAuthenticated, (req, res) => {
    const principal = req.principal!;
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    res.json({ divisions: divisionsVisibleTo(principal.divisionIds, organisationWide) });
  });

  app.get("/api/me", requireAuthenticated, (req, res) => {
    res.json({ subject: req.principal!.subject, roles: req.principal!.roles });
  });


  app.get("/api/projects", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    const organisationId = principal.organisationId;
    if (!projectRepository || !organisationId) {
      res.status(503).json({ error: "project_data_source_not_configured" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    const divisionId = typeof req.query.divisionId === "string" ? req.query.divisionId : undefined;
    if (divisionId && !organisationWide && !principal.divisionIds.includes(divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const projects = ProjectListSchema.parse(await projectRepository.list({
        organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, organisationWide,
      }, divisionId));
      res.status(200).json({ projects });
    } catch {
      res.status(503).json({ error: "project_data_temporarily_unavailable" });
    }
  });

  app.post("/api/projects", requireAnyRole("super_admin", "executive", "division_lead", "project_manager"), async (req, res) => {
    const principal = req.principal!;
    const organisationId = principal.organisationId;
    if (!projectRepository || !organisationId) {
      res.status(503).json({ error: "project_data_source_not_configured" });
      return;
    }
    const parsed = CreateProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_project_input" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    if (!organisationWide && !principal.divisionIds.includes(parsed.data.divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const project = await projectRepository.create({
        organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, organisationWide,
      }, parsed.data);
      res.status(201).json({ project });
    } catch {
      res.status(503).json({ error: "project_creation_temporarily_unavailable" });
    }
  });

  app.get(
    "/api/executive/overview",
    requireAnyRole("super_admin", "executive"),
    async (req, res) => {
      const organisationId = req.principal?.organisationId;
      if (!overviewProvider || !organisationId) {
        res.status(503).json({ error: "overview_data_source_not_configured" });
        return;
      }
      try {
        const rawOverview = await overviewProvider.getOverview(organisationId, req.principal!.subject);
        const overview = ExecutiveOverviewSchema.parse(rawOverview);
        res.status(200).json(overview);
      } catch {
        res.status(503).json({ error: "overview_temporarily_unavailable" });
      }
    },
  );

  app.use((_req, res) => res.status(404).json({ error: "not_found" }));
  return app;
}
