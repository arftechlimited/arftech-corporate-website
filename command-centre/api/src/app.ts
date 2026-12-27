import express from "express";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { TokenVerifier } from "./security/principal.js";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { requireAuthenticated, requireAnyRole } from "./security/authorization.js";
import { divisionsVisibleTo } from "./domain/divisions.js";
import { auditRequest, type AuditSink } from "./security/audit.js";
import { ExecutiveOverviewSchema, type ExecutiveOverviewProvider } from "./dashboard/overview.js";
import { CreateProjectSchema, ProjectListSchema, type ProjectRepository } from "./projects/contracts.js";
import { CreateTaskSchema, UpdateTaskSchema, TaskListSchema, type TaskRepository, TaskStatusSchema } from "./tasks/contracts.js";
import { CreateEnquirySchema, UpdateEnquirySchema, EnquiryListSchema, EnquiryStatusSchema, type CrmRepository } from "./crm/contracts.js";
import { CreateApprovalSchema, DecideApprovalSchema, ApprovalListSchema, ApprovalStatusSchema, ApprovalPolicyInputSchema, type ApprovalRepository } from "./approvals/contracts.js";
import { CreateSupplierSchema, CreatePurchaseRequisitionSchema, CreateBudgetSchema, SupplierListSchema, RequisitionListSchema, BudgetListSchema, FinanceSummarySchema, CurrencySchema, PurchaseRequisitionSchema, type FinanceRepository } from "./finance/contracts.js";
import { createPartnershipRouter } from "./partnerships/routes.js";
import type { PartnershipRepository } from "./partnerships/contracts.js";
import { createCrmMasterRouter } from "./crm/routes.js";
import type { CrmMasterRepository } from "./crm/contracts.js";
import { createContractRouter } from "./contracts/routes.js";
import type { ContractRepository } from "./contracts/contracts.js";
import { createNotificationRouter } from "./notifications/routes.js";
import { evaluateProductionReadiness } from "./operations/production-readiness.js";
import { capturePaystackWebhookRawBody } from "./store-guest-checkout/paystack-security.js";
import type { NotificationRepository } from "./notifications/contracts.js";
import { createIdFinderStaffMetadataProxyRouter } from "./idfinder/idfinder-staff-metadata-proxy.js";
import { getIdFinderStaffPlatformFetch } from "./runtime-bindings.js";
import { CreateStaffProfileSchema, CreateLeaveRequestSchema, StaffListSchema, LeaveRequestListSchema, LeaveStatusSchema, AttendanceListSchema, AttendanceRecordSchema, AnnouncementListSchema, AnnouncementSchema, CreateAnnouncementSchema, LifecycleCaseListSchema, LifecycleCaseSchema, CreateLifecycleCaseSchema, CreateLifecycleTaskSchema, UpdateLifecycleTaskSchema, LifecycleTaskSchema, type HrRepository } from "./hr/contracts.js";

export function createApp(tokenVerifier?: TokenVerifier, auditSink?: AuditSink, overviewProvider?: ExecutiveOverviewProvider, projectRepository?: ProjectRepository, taskRepository?: TaskRepository, crmRepository?: CrmRepository, approvalRepository?: ApprovalRepository, financeRepository?: FinanceRepository, hrRepository?: HrRepository, partnershipRepository?: PartnershipRepository, contractRepository?: ContractRepository, readinessCheck?: () => Promise<boolean>, notificationRepository?: NotificationRepository, sessionAuthentication?: RequestHandler, authenticationRouter?: RequestHandler, userAdministrationRouter?: RequestHandler, auditAdministrationRouter?: RequestHandler, invitationAdministrationRouter?: RequestHandler, catalogueRouter?: RequestHandler, publicCatalogueRouter?: RequestHandler, quotationRouter?: RequestHandler, orderRouter?: RequestHandler, servicePricingRouter?: RequestHandler, internalPricingRouter?: RequestHandler, storeFulfilmentRouter?: RequestHandler, stockReservationRouter?: RequestHandler, guestStoreCheckoutRouter?: RequestHandler, providerAccountsRouter?: RequestHandler, supplierCatalogueRouter?: RequestHandler, airtimeDataPricingRouter?: RequestHandler, internalAirtimeDataPricingRouter?: RequestHandler, customerShippingAddressesRouter?: RequestHandler, arewaReadinessRouter?: RequestHandler, promotionalAdminRouter?: RequestHandler, publicPromotionalRouter?: RequestHandler) {
  const app = express();

  // Correlate failures across the browser, API and Cloudflare without logging request bodies or credentials.
  app.use((_req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    next();
  });

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: false }));
  app.use(express.json({
    limit: "100kb",
    verify: (req, _res, buffer) => {
      // Preserve the exact bytes for Paystack HMAC verification before JSON parsing.
      // Other API requests do not retain an unnecessary raw-body copy.
      capturePaystackWebhookRawBody(req as express.Request & { rawBody?: Buffer }, buffer);
    },
  }));
  app.use(rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-8",
    identifier: "arftech-command-centre",
    keyGenerator: (req) => {
      // Cloudflare's Node HTTP adapter may not expose Express req.ip because
      // there is no conventional Node socket peer address. Prefer the
      // Cloudflare-populated client IP header, then fall back to the socket.
      // Never trust a caller-supplied X-Forwarded-For value here.
      const clientIp = req.get("cf-connecting-ip") ?? req.socket.remoteAddress;
      // Avoid ipKeyGenerator here: its validation probe expects a Node socket IP, which this Cloudflare adapter does not expose.
      return clientIp ? `cf:${clientIp.trim().toLowerCase()}` : "cf:unknown";
    },
    // Client identity is taken from Cloudflare's trusted cf-connecting-ip header above.
    // This Worker adapter does not expose Express's conventional socket IP, so disable
    // express-rate-limit's startup validation probes while retaining the live limiter.
    validate: false,
    legacyHeaders: false,
  }));
  app.use(auditRequest(auditSink));
  if (authenticationRouter) app.use(authenticationRouter);

  app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));
  
  app.get("/readyz", async (_req, res) => {
    if (!readinessCheck) {
      res.status(503).json({ status: "not_ready", reason: "database_not_configured" });
      return;
    }
    try {
      const ready = await readinessCheck();
      res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not_ready" });
    } catch {
      res.status(503).json({ status: "not_ready" });
    }
  });

  // Public storefront catalogue exposes approved and published products only.
  if (publicPromotionalRouter) app.use("/public", cors({
    origin: (origin, callback) => {
      if (!origin || ["https://arftech.com.ng", "https://www.arftech.com.ng"].includes(origin)) callback(null, true);
      else callback(null, false);
    },
    methods: ["GET", "HEAD", "OPTIONS"],
    allowedHeaders: ["Accept"],
    maxAge: 600,
  }), publicPromotionalRouter);

  if (publicCatalogueRouter) app.use("/public", cors({
    origin: (origin, callback) => {
      if (!origin || ["https://arftech.com.ng", "https://www.arftech.com.ng"].includes(origin)) callback(null, true);
      else callback(null, false);
    },
    methods: ["GET", "HEAD", "POST", "OPTIONS"],
    allowedHeaders: ["Accept", "Content-Type"],
    maxAge: 600,
  }), publicCatalogueRouter);

  // Private server-to-server pricing sync authenticates with its dedicated secret, not a customer/staff session.
  if (internalPricingRouter) app.use("/api/internal/service-pricing", internalPricingRouter);
  if (internalAirtimeDataPricingRouter) app.use("/api/internal/airtime-data-pricing", internalAirtimeDataPricingRouter);
  // Private stock operations authenticate with a dedicated server-to-server secret.
  if (stockReservationRouter) app.use("/api/internal/stock", stockReservationRouter);

  // Public guest checkout is limited to the official storefront origins and its capability header.
  if (guestStoreCheckoutRouter) app.use("/api/store", cors({
    origin: ["https://arftech.com.ng", "https://www.arftech.com.ng"],
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Accept", "Content-Type", "X-Guest-Order-Access"],
    maxAge: 600,
  }), guestStoreCheckoutRouter);

  // Cookie-backed sessions are injected only when a trusted principal resolver is configured.
  if (sessionAuthentication) app.use("/api", sessionAuthentication);

  // Private metadata-only ID Finder staff support. The Platform API independently
  // verifies the short-lived assertion and enforces grants, scope, and consent.
  app.use("/api/internal/idfinder/staff-metadata", createIdFinderStaffMetadataProxyRouter({
    platformFetch: getIdFinderStaffPlatformFetch(),
    privateKeyPem: process.env.IDFINDER_STAFF_ASSERTION_PRIVATE_KEY,
    internalServiceSecret: process.env.IDFINDER_INTERNAL_SERVICE_SECRET,
  }));

  // The public collection-point directory is read-only and limited to the two official storefront origins.
  app.use("/api/store/collection-points", cors({
    origin: ["https://arftech.com.ng", "https://www.arftech.com.ng"],
    methods: ["GET", "OPTIONS"],
    allowedHeaders: ["Accept"],
    maxAge: 600,
  }));

  // Until a real identity provider verifier is configured, protected routes fail closed.
  app.use("/api", async (req, res, next) => {
    // Narrow read-only exceptions: the public collection-point directory, plus the private delivery-rate feed which still enforces its own timing-safe service secret in the route handler.
    if ((req.method === "GET" && (req.path === "/store/collection-points" || req.path === "/internal/store/delivery-rates")) || (req.method === "POST" && req.path === "/internal/store/delivery-quote")) { next(); return; }
    if (req.principal) { next(); return; }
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

  if (storeFulfilmentRouter) app.use("/api", storeFulfilmentRouter);
  if (userAdministrationRouter) app.use("/api/admin", userAdministrationRouter);
  if (invitationAdministrationRouter) app.use("/api/admin", invitationAdministrationRouter);
  if (providerAccountsRouter) app.use("/api", providerAccountsRouter);
  if (supplierCatalogueRouter) app.use("/api", supplierCatalogueRouter);
  if (auditAdministrationRouter) app.use("/api/admin", auditAdministrationRouter);
  if (customerShippingAddressesRouter) app.use("/api/admin/customer-shipping-addresses", customerShippingAddressesRouter);
  if (arewaReadinessRouter) app.use("/api/admin", arewaReadinessRouter);
  if (promotionalAdminRouter) app.use("/api/admin", promotionalAdminRouter);

  app.get("/api/admin/production-readiness", requireAnyRole("super_admin", "executive"), async (_req, res) => {
    const report = evaluateProductionReadiness(process.env);
    let databaseConnectivity: "reachable" | "unavailable" | "not_configured" = "not_configured";
    if (readinessCheck) {
      try { databaseConnectivity = await readinessCheck() ? "reachable" : "unavailable"; }
      catch { databaseConnectivity = "unavailable"; }
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ ...report, databaseConnectivity, checkedAt: new Date().toISOString() });
  });

  if (catalogueRouter) app.use("/api", catalogueRouter);
  if (quotationRouter) app.use("/api", quotationRouter);
  if (orderRouter) app.use("/api", orderRouter);
  if (servicePricingRouter) app.use("/api", servicePricingRouter);
  if (airtimeDataPricingRouter) app.use("/api", airtimeDataPricingRouter);

  app.use("/api", createCrmMasterRouter(crmRepository as (CrmRepository & CrmMasterRepository) | undefined));
  app.use("/api", createPartnershipRouter(partnershipRepository));
  app.use("/api", createContractRouter(contractRepository));
  app.use("/api", createNotificationRouter(notificationRepository));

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


  app.get("/api/tasks", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!taskRepository || !principal.organisationId) {
      res.status(503).json({ error: "task_data_source_not_configured" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    const divisionId = typeof req.query.divisionId === "string" ? req.query.divisionId : undefined;
    const statusValue = typeof req.query.status === "string" ? req.query.status : undefined;
    const parsedStatus = statusValue === undefined ? undefined : TaskStatusSchema.safeParse(statusValue);
    if (parsedStatus && !parsedStatus.success) {
      res.status(400).json({ error: "invalid_task_status_filter" });
      return;
    }
    if (divisionId && !organisationWide && !principal.divisionIds.includes(divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const tasks = TaskListSchema.parse(await taskRepository.list({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, projectIds: principal.projectIds, organisationWide,
      }, { divisionId, status: parsedStatus?.success ? parsedStatus.data : undefined }));
      res.status(200).json({ tasks });
    } catch {
      res.status(503).json({ error: "task_data_temporarily_unavailable" });
    }
  });

  app.post("/api/tasks", requireAnyRole("super_admin", "executive", "division_lead", "project_manager"), async (req, res) => {
    const principal = req.principal!;
    if (!taskRepository || !principal.organisationId) {
      res.status(503).json({ error: "task_data_source_not_configured" });
      return;
    }
    const parsed = CreateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_task_input" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    if (!organisationWide && !principal.divisionIds.includes(parsed.data.divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const task = await taskRepository.create({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, projectIds: principal.projectIds, organisationWide,
      }, parsed.data);
      res.status(201).json({ task });
    } catch {
      res.status(503).json({ error: "task_creation_temporarily_unavailable" });
    }
  });

  app.patch("/api/tasks/:taskId", requireAnyRole("super_admin", "executive", "division_lead", "project_manager", "staff"), async (req, res) => {
    const principal = req.principal!;
    const taskId = typeof req.params.taskId === "string" ? req.params.taskId : undefined;
    if (!taskId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(taskId)) {
      res.status(400).json({ error: "invalid_task_id" });
      return;
    }
    if (!taskRepository || !principal.organisationId) {
      res.status(503).json({ error: "task_data_source_not_configured" });
      return;
    }
    const parsed = UpdateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_task_update" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    try {
      const task = await taskRepository.update({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, projectIds: principal.projectIds, organisationWide,
      }, taskId, parsed.data);
      if (task === null) {
        res.status(404).json({ error: "task_not_found" });
        return;
      }
      res.status(200).json({ task });
    } catch {
      res.status(503).json({ error: "task_update_temporarily_unavailable" });
    }
  });


  app.get("/api/crm/enquiries", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!crmRepository || !principal.organisationId) {
      res.status(503).json({ error: "crm_data_source_not_configured" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    const divisionId = typeof req.query.divisionId === "string" ? req.query.divisionId : undefined;
    const statusValue = typeof req.query.status === "string" ? req.query.status : undefined;
    const parsedStatus = statusValue === undefined ? undefined : EnquiryStatusSchema.safeParse(statusValue);
    if (parsedStatus && !parsedStatus.success) {
      res.status(400).json({ error: "invalid_enquiry_status_filter" });
      return;
    }
    if (divisionId && !organisationWide && !principal.divisionIds.includes(divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const enquiries = EnquiryListSchema.parse(await crmRepository.list({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, organisationWide,
      }, { divisionId, status: parsedStatus?.success ? parsedStatus.data : undefined }));
      res.status(200).json({ enquiries });
    } catch {
      res.status(503).json({ error: "crm_data_temporarily_unavailable" });
    }
  });

  app.post("/api/crm/enquiries", requireAnyRole("super_admin", "executive", "division_lead", "project_manager", "staff"), async (req, res) => {
    const principal = req.principal!;
    if (!crmRepository || !principal.organisationId) {
      res.status(503).json({ error: "crm_data_source_not_configured" });
      return;
    }
    const parsed = CreateEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_enquiry_input" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    if (parsed.data.divisionId && !organisationWide && !principal.divisionIds.includes(parsed.data.divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const enquiry = await crmRepository.create({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, organisationWide,
      }, parsed.data);
      res.status(201).json({ enquiry });
    } catch {
      res.status(503).json({ error: "enquiry_creation_temporarily_unavailable" });
    }
  });

  app.patch("/api/crm/enquiries/:enquiryId", requireAnyRole("super_admin", "executive", "division_lead", "project_manager", "staff"), async (req, res) => {
    const principal = req.principal!;
    const enquiryId = typeof req.params.enquiryId === "string" ? req.params.enquiryId : undefined;
    if (!enquiryId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(enquiryId)) {
      res.status(400).json({ error: "invalid_enquiry_id" });
      return;
    }
    if (!crmRepository || !principal.organisationId) {
      res.status(503).json({ error: "crm_data_source_not_configured" });
      return;
    }
    const parsed = UpdateEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_enquiry_update" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    if (parsed.data.divisionId && !organisationWide && !principal.divisionIds.includes(parsed.data.divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const enquiry = await crmRepository.update({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        divisionIds: principal.divisionIds, organisationWide,
      }, enquiryId, parsed.data);
      if (enquiry === null) {
        res.status(404).json({ error: "enquiry_not_found" });
        return;
      }
      res.status(200).json({ enquiry });
    } catch {
      res.status(503).json({ error: "enquiry_update_temporarily_unavailable" });
    }
  });


  app.get("/api/approvals/:approvalId/history", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    const approvalId = typeof req.params.approvalId === "string" ? req.params.approvalId : undefined;
    if (!approvalId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(approvalId)) { res.status(400).json({ error: "invalid_approval_id" }); return; }
    if (!approvalRepository || !principal.organisationId) { res.status(503).json({ error: "approval_data_source_not_configured" }); return; }
    try {
      const events = await approvalRepository.listHistory({ organisationId: principal.organisationId, actorSubject: principal.subject, roles: principal.roles }, approvalId);
      res.status(200).json({ events });
    } catch { res.status(503).json({ error: "approval_history_temporarily_unavailable" }); }
  });

  app.get("/api/approvals/policies", requireAnyRole("super_admin"), async (req, res) => {
    const principal = req.principal!;
    if (!approvalRepository?.listPolicies || !principal.organisationId) {
      res.status(503).json({ error: "approval_policy_data_source_not_configured" }); return;
    }
    try {
      const policies = await approvalRepository.listPolicies({
        organisationId: principal.organisationId, actorSubject: principal.subject, roles: principal.roles,
      });
      res.status(200).json({ policies });
    } catch {
      res.status(503).json({ error: "approval_policies_temporarily_unavailable" });
    }
  });

  app.put("/api/approvals/policies", requireAnyRole("super_admin"), async (req, res) => {
    const principal = req.principal!;
    if (!approvalRepository?.upsertPolicy || !principal.organisationId) {
      res.status(503).json({ error: "approval_policy_data_source_not_configured" }); return;
    }
    const parsed = ApprovalPolicyInputSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_approval_policy" }); return; }
    try {
      const policy = await approvalRepository.upsertPolicy({
        organisationId: principal.organisationId, actorSubject: principal.subject, roles: principal.roles,
      }, parsed.data);
      res.status(200).json({ policy });
    } catch {
      res.status(503).json({ error: "approval_policy_update_temporarily_unavailable" });
    }
  });

  app.get("/api/approvals", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!approvalRepository || !principal.organisationId) {
      res.status(503).json({ error: "approval_data_source_not_configured" });
      return;
    }
    const statusValue = typeof req.query.status === "string" ? req.query.status : undefined;
    const parsedStatus = statusValue === undefined ? undefined : ApprovalStatusSchema.safeParse(statusValue);
    if (parsedStatus && !parsedStatus.success) {
      res.status(400).json({ error: "invalid_approval_status_filter" });
      return;
    }
    try {
      const approvals = ApprovalListSchema.parse(await approvalRepository.list({
        organisationId: principal.organisationId,
        actorSubject: principal.subject,
        roles: principal.roles,
      }, { status: parsedStatus?.success ? parsedStatus.data : undefined }));
      res.status(200).json({ approvals });
    } catch {
      res.status(503).json({ error: "approval_data_temporarily_unavailable" });
    }
  });

  app.post("/api/approvals", requireAnyRole("super_admin", "executive", "division_lead", "project_manager", "finance", "staff"), async (req, res) => {
    const principal = req.principal!;
    if (!approvalRepository || !principal.organisationId) {
      res.status(503).json({ error: "approval_data_source_not_configured" });
      return;
    }
    const parsed = CreateApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_approval_input" });
      return;
    }
    try {
      const approval = await approvalRepository.create({
        organisationId: principal.organisationId,
        actorSubject: principal.subject,
        roles: principal.roles,
      }, parsed.data);
      res.status(201).json({ approval });
    } catch (error) {
      if (error instanceof Error && ["approval_amount_required","approval_financial_policy_missing","approval_amount_exceeds_authority_limit"].includes(error.message)) {
        res.status(422).json({ error: error.message }); return;
      }
      res.status(503).json({ error: "approval_submission_temporarily_unavailable" });
    }
  });

  app.post("/api/approvals/:approvalId/decision", requireAnyRole("super_admin", "executive", "finance"), async (req, res) => {
    const principal = req.principal!;
    const approvalId = typeof req.params.approvalId === "string" ? req.params.approvalId : undefined;
    if (!approvalId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(approvalId)) {
      res.status(400).json({ error: "invalid_approval_id" });
      return;
    }
    if (!approvalRepository || !principal.organisationId) {
      res.status(503).json({ error: "approval_data_source_not_configured" });
      return;
    }
    const parsed = DecideApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_approval_decision" });
      return;
    }
    try {
      const approval = await approvalRepository.decide({
        organisationId: principal.organisationId,
        actorSubject: principal.subject,
        roles: principal.roles,
      }, approvalId, parsed.data);
      if (approval === null) {
        res.status(404).json({ error: "approval_not_found_or_not_actionable" });
        return;
      }
      res.status(200).json({ approval });
    } catch (error) {
      if (error instanceof Error && error.message === "approval_policy_role_required") {
        res.status(403).json({ error: "approval_policy_role_required" }); return;
      }
      if (error instanceof Error && error.message === "approval_financial_authority_required") {
        res.status(403).json({ error: "approval_financial_authority_required" }); return;
      }
      if (error instanceof Error && ["approval_amount_required","approval_financial_policy_missing","approval_amount_exceeds_authority_limit"].includes(error.message)) {
        res.status(422).json({ error: error.message }); return;
      }
      if (error instanceof Error && (error.message === "approval_stage_authority_required" || error.message === "approval_stage_assignee_not_eligible")) {
        res.status(403).json({ error: error.message }); return;
      }
      res.status(503).json({ error: "approval_decision_temporarily_unavailable" });
    }
  });



  // Finance and procurement. The repository enforces tenant membership and database scope.
  app.get("/api/finance/suppliers", requireAnyRole("super_admin", "executive", "finance"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    try {
      const suppliers = SupplierListSchema.parse(await financeRepository.listSuppliers({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide: true,
      }));
      res.status(200).json({ suppliers });
    } catch { res.status(503).json({ error: "finance_suppliers_temporarily_unavailable" }); }
  });

  app.post("/api/finance/suppliers", requireAnyRole("super_admin", "executive", "finance"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    const parsed = CreateSupplierSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_supplier_input" }); return; }
    try {
      const supplier = SupplierListSchema.element.parse(await financeRepository.createSupplier({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide: true,
      }, parsed.data));
      res.status(201).json({ supplier });
    } catch { res.status(503).json({ error: "supplier_creation_temporarily_unavailable" }); }
  });

  app.get("/api/finance/requisitions", requireAnyRole("super_admin", "executive", "finance", "division_lead", "project_manager", "staff"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    const statusValue = typeof req.query.status === "string" ? req.query.status : undefined;
    const status = statusValue === undefined ? undefined : PurchaseRequisitionSchema.shape.status.safeParse(statusValue);
    if (status && !status.success) { res.status(400).json({ error: "invalid_requisition_status_filter" }); return; }
    const divisionId = typeof req.query.divisionId === "string" ? req.query.divisionId : undefined;
    const organisationWide = p.roles.some((r) => r === "super_admin" || r === "executive" || r === "finance");
    if (divisionId && !organisationWide && !p.divisionIds.includes(divisionId)) { res.status(403).json({ error: "division_scope_denied" }); return; }
    try {
      const requisitions = RequisitionListSchema.parse(await financeRepository.listRequisitions({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide,
      }, { status: status?.success ? status.data : undefined, divisionId }));
      res.status(200).json({ requisitions });
    } catch { res.status(503).json({ error: "requisitions_temporarily_unavailable" }); }
  });

  app.post("/api/finance/requisitions", requireAnyRole("super_admin", "executive", "finance", "division_lead", "project_manager", "staff"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    const parsed = CreatePurchaseRequisitionSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_requisition_input" }); return; }
    const organisationWide = p.roles.some((r) => r === "super_admin" || r === "executive" || r === "finance");
    if (!organisationWide && !p.divisionIds.includes(parsed.data.divisionId)) { res.status(403).json({ error: "division_scope_denied" }); return; }
    try {
      const requisition = RequisitionListSchema.element.parse(await financeRepository.createRequisition({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide,
      }, parsed.data));
      res.status(201).json({ requisition });
    } catch { res.status(503).json({ error: "requisition_submission_temporarily_unavailable" }); }
  });

  app.post("/api/finance/budgets", requireAnyRole("super_admin", "executive", "finance"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    const parsed = CreateBudgetSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_budget_input" }); return; }
    try {
      const budget = BudgetListSchema.element.parse(await financeRepository.createBudget({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide: true,
      }, parsed.data));
      res.status(201).json({ budget });
    } catch { res.status(503).json({ error: "budget_allocation_temporarily_unavailable" }); }
  });

  app.get("/api/finance/budgets", requireAnyRole("super_admin", "executive", "finance", "division_lead", "project_manager"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    const yearValue = typeof req.query.fiscalYear === "string" ? Number(req.query.fiscalYear) : undefined;
    if (yearValue !== undefined && (!Number.isInteger(yearValue) || yearValue < 2020 || yearValue > 2100)) {
      res.status(400).json({ error: "invalid_fiscal_year" }); return;
    }
    try {
      const budgets = BudgetListSchema.parse(await financeRepository.listBudgets({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.some((r) => r === "super_admin" || r === "executive" || r === "finance"),
      }, { fiscalYear: yearValue }));
      res.status(200).json({ budgets });
    } catch { res.status(503).json({ error: "budgets_temporarily_unavailable" }); }
  });

  app.get("/api/finance/summary", requireAnyRole("super_admin", "executive", "finance"), async (req, res) => {
    const p = req.principal!;
    if (!financeRepository || !p.organisationId) { res.status(503).json({ error: "finance_data_source_not_configured" }); return; }
    const currency = CurrencySchema.safeParse(typeof req.query.currency === "string" ? req.query.currency : "NGN");
    if (!currency.success) { res.status(400).json({ error: "invalid_currency" }); return; }
    try {
      const summary = FinanceSummarySchema.parse(await financeRepository.getSummary({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide: true,
      }, currency.data));
      res.status(200).json({ summary });
    } catch { res.status(503).json({ error: "finance_summary_temporarily_unavailable" }); }
  });

  // People and HR: identity accounts must already exist and HR records never grant access.
  app.get("/api/hr/staff", requireAnyRole("super_admin", "executive", "division_lead"), async (req, res) => {
    const principal = req.principal!;
    if (!hrRepository || !principal.organisationId) {
      res.status(503).json({ error: "hr_data_source_not_configured" });
      return;
    }
    const organisationWide = principal.roles.includes("super_admin") || principal.roles.includes("executive");
    const divisionId = typeof req.query.divisionId === "string" ? req.query.divisionId : undefined;
    if (divisionId && !organisationWide && !principal.divisionIds.includes(divisionId)) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    try {
      const staff = StaffListSchema.parse(await hrRepository.listStaff({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        roles: principal.roles, divisionIds: principal.divisionIds, organisationWide,
      }, divisionId));
      res.status(200).json({ staff });
    } catch {
      res.status(503).json({ error: "hr_staff_directory_temporarily_unavailable" });
    }
  });

  app.post("/api/hr/staff", requireAnyRole("super_admin", "executive"), async (req, res) => {
    const principal = req.principal!;
    if (!hrRepository || !principal.organisationId) {
      res.status(503).json({ error: "hr_data_source_not_configured" });
      return;
    }
    const parsed = CreateStaffProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_staff_profile" });
      return;
    }
    try {
      const staff = StaffListSchema.element.parse(await hrRepository.createStaff({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        roles: principal.roles, divisionIds: principal.divisionIds,
        organisationWide: true,
      }, parsed.data));
      res.status(201).json({ staff });
    } catch {
      res.status(503).json({ error: "staff_profile_creation_temporarily_unavailable" });
    }
  });



  app.get("/api/hr/lifecycle-cases", requireAuthenticated, async (req, res) => {
    const p = req.principal!;
    if (!hrRepository?.listLifecycleCases || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    try {
      const cases = LifecycleCaseListSchema.parse(await hrRepository.listLifecycleCases({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }));
      res.status(200).json({ cases });
    } catch { res.status(503).json({ error: "lifecycle_cases_temporarily_unavailable" }); }
  });

  app.post("/api/hr/lifecycle-cases", requireAnyRole("super_admin", "executive", "division_lead"), async (req, res) => {
    const p = req.principal!;
    if (!hrRepository?.createLifecycleCase || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    const parsed = CreateLifecycleCaseSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_lifecycle_case" }); return; }
    try {
      const item = LifecycleCaseSchema.parse(await hrRepository.createLifecycleCase({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }, parsed.data));
      res.status(201).json({ case: item });
    } catch { res.status(409).json({ error: "lifecycle_case_creation_conflict_or_forbidden" }); }
  });

  app.post("/api/hr/lifecycle-cases/:caseId/tasks", requireAnyRole("super_admin", "executive", "division_lead"), async (req, res) => {
    const p = req.principal!;
    const caseId = typeof req.params.caseId === "string" ? req.params.caseId : "";
    if (!hrRepository?.addLifecycleTask || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(caseId)) {
      res.status(400).json({ error: "invalid_lifecycle_case_id" }); return;
    }
    const parsed = CreateLifecycleTaskSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_lifecycle_task" }); return; }
    try {
      const task = LifecycleTaskSchema.parse(await hrRepository.addLifecycleTask({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }, caseId, parsed.data));
      res.status(201).json({ task });
    } catch { res.status(409).json({ error: "lifecycle_task_creation_conflict_or_forbidden" }); }
  });

  app.patch("/api/hr/lifecycle-tasks/:taskId", requireAuthenticated, async (req, res) => {
    const p = req.principal!;
    const taskId = typeof req.params.taskId === "string" ? req.params.taskId : "";
    if (!hrRepository?.updateLifecycleTask || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(taskId)) {
      res.status(400).json({ error: "invalid_lifecycle_task_id" }); return;
    }
    const parsed = UpdateLifecycleTaskSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_lifecycle_task_update" }); return; }
    try {
      const task = LifecycleTaskSchema.parse(await hrRepository.updateLifecycleTask({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }, taskId, parsed.data));
      res.status(200).json({ task });
    } catch { res.status(403).json({ error: "lifecycle_task_update_forbidden_or_unavailable" }); }
  });

  app.get("/api/hr/attendance", requireAuthenticated, async (req, res) => {
    const p = req.principal!;
    if (!hrRepository || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    const from = typeof req.query.from === "string" ? req.query.from : undefined;
    const to = typeof req.query.to === "string" ? req.query.to : undefined;
    if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) || (from && to && from > to)) {
      res.status(400).json({ error: "invalid_attendance_date_range" }); return;
    }
    try {
      const attendance = AttendanceListSchema.parse(await hrRepository.listAttendance({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }, { from, to }));
      res.status(200).json({ attendance });
    } catch { res.status(503).json({ error: "attendance_records_temporarily_unavailable" }); }
  });

  app.post("/api/hr/attendance/clock-in", requireAuthenticated, async (req, res) => {
    const p = req.principal!;
    if (!hrRepository || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    try {
      const attendance = AttendanceRecordSchema.parse(await hrRepository.clockIn({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }));
      res.status(201).json({ attendance });
    } catch { res.status(409).json({ error: "clock_in_unavailable_or_already_recorded" }); }
  });

  app.post("/api/hr/attendance/clock-out", requireAuthenticated, async (req, res) => {
    const p = req.principal!;
    if (!hrRepository || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    try {
      const attendance = AttendanceRecordSchema.parse(await hrRepository.clockOut({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }));
      res.status(200).json({ attendance });
    } catch { res.status(409).json({ error: "open_attendance_record_not_found" }); }
  });

  app.get("/api/hr/announcements", requireAuthenticated, async (req, res) => {
    const p = req.principal!;
    if (!hrRepository || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    try {
      const announcements = AnnouncementListSchema.parse(await hrRepository.listAnnouncements({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds,
        organisationWide: p.roles.includes("super_admin") || p.roles.includes("executive"),
      }));
      res.status(200).json({ announcements });
    } catch { res.status(503).json({ error: "announcements_temporarily_unavailable" }); }
  });

  app.post("/api/hr/announcements", requireAnyRole("super_admin", "executive", "division_lead"), async (req, res) => {
    const p = req.principal!;
    if (!hrRepository || !p.organisationId) { res.status(503).json({ error: "hr_data_source_not_configured" }); return; }
    const parsed = CreateAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_announcement" }); return; }
    const organisationWide = p.roles.includes("super_admin") || p.roles.includes("executive");
    if (parsed.data.divisionId && !organisationWide && !p.divisionIds.includes(parsed.data.divisionId)) {
      res.status(403).json({ error: "division_scope_denied" }); return;
    }
    if (!parsed.data.divisionId && !organisationWide) {
      res.status(403).json({ error: "organisation_wide_announcement_not_permitted" }); return;
    }
    try {
      const announcement = AnnouncementSchema.parse(await hrRepository.createAnnouncement({
        organisationId: p.organisationId, actorSubject: p.subject, roles: p.roles,
        divisionIds: p.divisionIds, organisationWide,
      }, parsed.data));
      res.status(201).json({ announcement });
    } catch { res.status(503).json({ error: "announcement_publish_temporarily_unavailable" }); }
  });

  app.get("/api/hr/leave-requests", requireAuthenticated, async (req, res) => {
    const principal = req.principal!;
    if (!hrRepository || !principal.organisationId) {
      res.status(503).json({ error: "hr_data_source_not_configured" });
      return;
    }
    const statusValue = typeof req.query.status === "string" ? req.query.status : undefined;
    const parsedStatus = statusValue === undefined ? undefined : LeaveStatusSchema.safeParse(statusValue);
    if (parsedStatus && !parsedStatus.success) {
      res.status(400).json({ error: "invalid_leave_status_filter" });
      return;
    }
    try {
      const leaveRequests = LeaveRequestListSchema.parse(await hrRepository.listLeaveRequests({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        roles: principal.roles, divisionIds: principal.divisionIds,
        organisationWide: principal.roles.includes("super_admin") || principal.roles.includes("executive"),
      }, { status: parsedStatus?.success ? parsedStatus.data : undefined }));
      res.status(200).json({ leaveRequests });
    } catch {
      res.status(503).json({ error: "leave_requests_temporarily_unavailable" });
    }
  });

  app.post("/api/hr/leave-requests", requireAnyRole("super_admin", "executive", "division_lead", "project_manager", "finance", "staff"), async (req, res) => {
    const principal = req.principal!;
    if (!hrRepository || !principal.organisationId) {
      res.status(503).json({ error: "hr_data_source_not_configured" });
      return;
    }
    const parsed = CreateLeaveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_leave_request" });
      return;
    }
    try {
      const leaveRequest = LeaveRequestListSchema.element.parse(await hrRepository.createLeaveRequest({
        organisationId: principal.organisationId, actorSubject: principal.subject,
        roles: principal.roles, divisionIds: principal.divisionIds,
        organisationWide: principal.roles.includes("super_admin") || principal.roles.includes("executive"),
      }, parsed.data));
      res.status(201).json({ leaveRequest });
    } catch {
      res.status(503).json({ error: "leave_request_submission_temporarily_unavailable" });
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

  // Cloudflare Workers serves the dashboard through its Assets binding; the
  // Node/Render runtime keeps the existing same-origin static-file behavior.
  if (process.env.COMMAND_CENTRE_SERVE_STATIC !== "false") {
    const webRootCandidates = [
      resolve(process.cwd(), "command-centre/web"),
      resolve(process.cwd(), "../web"),
    ];
    const webRoot = process.env.COMMAND_CENTRE_WEB_ROOT
      ? resolve(process.env.COMMAND_CENTRE_WEB_ROOT)
      : webRootCandidates.find(existsSync) ?? webRootCandidates[0]!;
    app.use(express.static(webRoot, {
      index: "index.html",
      dotfiles: "deny",
      fallthrough: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html")) res.setHeader("Cache-Control", "no-store");
      },
    }));
  }

  app.use((_req, res) => res.status(404).json({ error: "not_found" }));

  const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const candidate = error && typeof error === "object"
      ? (error as { status?: unknown; statusCode?: unknown }).status
        ?? (error as { statusCode?: unknown }).statusCode
      : undefined;
    const status = typeof candidate === "number" && Number.isInteger(candidate) && candidate >= 400 && candidate <= 599
      ? candidate
      : 500;
    const requestId = typeof res.locals.requestId === "string" ? res.locals.requestId : randomUUID();
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error("command_centre_api_request_failed", {
      requestId,
      method: req.method,
      path: req.path,
      status,
      errorName: errorName.slice(0, 80),
    });
    const rawErrorCode = error && typeof error === "object"
      ? (error as { code?: unknown }).code
      : undefined;
    const safeErrorMessage = error instanceof Error
      ? error.message
          .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[redacted-connection-string]")
          .replace(/(password|passwd|secret|token|authorization|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
          .replace(/https?:\/\/[^\s]+/gi, "[redacted-url]")
          .slice(0, 240)
      : "Unknown error";
    const safeErrorLocation = error instanceof Error && typeof error.stack === "string"
      ? error.stack.split("\n").slice(1, 6)
          .map((line) => line.trim()
            .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[redacted-connection-string]")
            .replace(/https?:\/\/[^\s]+/gi, "[redacted-url]")
            .slice(0, 180))
          .join(" | ")
          .slice(0, 600)
      : undefined;
    const diagnosticAllowed = req.path === "/api/admin/email-test"
      || req.path === "/api/store/internal/customer-platform-receipt";
    const diagnostic = diagnosticAllowed
      ? {
          name: errorName.slice(0, 80),
          ...(typeof rawErrorCode === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(rawErrorCode)
            ? { code: rawErrorCode }
            : {}),
          message: safeErrorMessage,
          ...(safeErrorLocation ? { location: safeErrorLocation } : {}),
        }
      : undefined;
    res.status(status).json({
      error: status >= 500 ? "internal_server_error" : "request_failed",
      requestId,
      ...(diagnostic ? { diagnostic } : {}),
    });
  };
  app.use(errorHandler);
  return app;
}
