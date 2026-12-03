import { createApp } from "./app.js";
import { PostgresExecutiveOverviewProvider } from "./dashboard/postgres-overview-provider.js";
import { createOidcTokenVerifier } from "./security/oidc-verifier.js";
import { createDatabaseFromEnvironment } from "./database/postgres-database.js";
import { createPostgresAuditSink } from "./security/postgres-audit-sink.js";
import { PostgresWebSessionStore } from "./security/postgres-session-store.js";
import { PostgresPrincipalResolver } from "./security/postgres-principal-resolver.js";
import { FirstAdminBootstrap } from "./security/first-admin-bootstrap.js";
import { createSessionAuthenticationMiddleware } from "./security/session-authentication.js";
import { PostgresOidcTransactionStore } from "./security/postgres-oidc-transaction-store.js";
import { createOidcLoginRouter } from "./security/oidc-login-router.js";
import { PostgresUserAdministrationRepository, createUserAdministrationRouter } from "./admin/user-administration.js";
import { PostgresAuditAdministrationRepository, createAuditAdministrationRouter } from "./admin/audit-administration.js";
import { PostgresInvitationRepository, createInvitationAdministrationRouter } from "./admin/user-invitations.js";
import { ResendInvitationEmailSender } from "./admin/invitation-email.js";
import { PostgresProjectRepository } from "./projects/postgres-project-repository.js";
import { PostgresTaskRepository } from "./tasks/postgres-task-repository.js";
import { PostgresCrmRepository } from "./crm/postgres-crm-repository.js";
import { PostgresNotificationRepository } from "./notifications/postgres-notification-repository.js";
import { PostgresApprovalRepository } from "./approvals/postgres-approval-repository.js";
import { PostgresFinanceRepository } from "./finance/postgres-finance-repository.js";
import { PostgresHrRepository } from "./hr/postgres-hr-repository.js";
import { PostgresPartnershipRepository } from "./partnerships/postgres-partnership-repository.js";
import { PostgresContractRepository } from "./contracts/postgres-contract-repository.js";
import { createCatalogueRouter, createPublicCatalogueRouter } from "./catalogue/routes.js";
import { ResendPublicEnquiryNotifier } from "./catalogue/public-enquiry-notifier.js";
import { createQuotationRouter, ResendQuotationEmailSender } from "./quotations/routes.js";
import { createOrderRouter } from "./orders/routes.js";
import { createInventoryAssertionBridge } from "./security/inventory-assertion-bridge.js";

const port = Number(process.env.PORT ?? 10000);
const issuer = process.env.OIDC_ISSUER;
const oidcClientId = process.env.OIDC_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
const oidcClientSecret = process.env.OIDC_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;
const audience = process.env.OIDC_AUDIENCE;
const jwksUrl = process.env.OIDC_JWKS_URL;

const bearerConfiguredCount = [audience, jwksUrl].filter(Boolean).length;
if (bearerConfiguredCount !== 0 && (bearerConfiguredCount !== 2 || !issuer)) {
  throw new Error("OIDC bearer verification requires OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URL together");
}
const tokenVerifier = bearerConfiguredCount === 2
  ? createOidcTokenVerifier({ issuer: issuer!, audience: audience!, jwksUrl: jwksUrl! })
  : undefined;

const loginEnvironment = [
  issuer,
  oidcClientId,
  oidcClientSecret,
  process.env.OIDC_REDIRECT_URI,
  process.env.OIDC_POST_LOGIN_REDIRECT_URL,
  process.env.OIDC_TRANSACTION_ENCRYPTION_KEY,
];
const loginConfiguredCount = loginEnvironment.filter(Boolean).length;
if (loginConfiguredCount !== 0 && loginConfiguredCount !== loginEnvironment.length) {
  throw new Error("OIDC login configuration is incomplete; set issuer, client credentials, redirect URLs and transaction encryption key together");
}

const emailConfiguredCount = [process.env.RESEND_API_KEY, process.env.EMAIL_FROM].filter(Boolean).length;
if (emailConfiguredCount !== 0 && emailConfiguredCount !== 2) throw new Error("Invitation email requires RESEND_API_KEY and EMAIL_FROM together");
if (emailConfiguredCount === 2 && loginConfiguredCount !== loginEnvironment.length) throw new Error("Invitation email requires the complete OIDC browser-login configuration");
const invitationEmailSender = emailConfiguredCount === 2
  ? new ResendInvitationEmailSender(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!)
  : undefined;


const inventoryBridgeValues = [
  process.env.INVENTORY_ASSERTION_ISSUER,
  process.env.INVENTORY_ASSERTION_AUDIENCE,
  process.env.INVENTORY_ASSERTION_KEY_ID,
  process.env.INVENTORY_ASSERTION_PRIVATE_KEY,
  process.env.INVENTORY_API_BASE_URL,
];
const inventoryBridgeConfiguredCount = inventoryBridgeValues.filter(Boolean).length;
if (inventoryBridgeConfiguredCount !== 0 && inventoryBridgeConfiguredCount !== inventoryBridgeValues.length) {
  throw new Error("Inventory assertion bridge requires issuer, audience, key ID, private key and API URL together");
}
const inventoryAssertionBridge = inventoryBridgeConfiguredCount === inventoryBridgeValues.length
  ? createInventoryAssertionBridge({
      issuer: process.env.INVENTORY_ASSERTION_ISSUER!,
      audience: process.env.INVENTORY_ASSERTION_AUDIENCE!,
      keyId: process.env.INVENTORY_ASSERTION_KEY_ID!,
      privateKeyPem: process.env.INVENTORY_ASSERTION_PRIVATE_KEY!.replace(/\\n/gu, "\\n"),
      apiBaseUrl: process.env.INVENTORY_API_BASE_URL!,
    })
  : undefined;
\nconst database = createDatabaseFromEnvironment();
if (loginConfiguredCount === loginEnvironment.length && !database) {
  throw new Error("OIDC login requires DATABASE_URL for transaction and session storage");
}

const overviewProvider = database ? new PostgresExecutiveOverviewProvider(database) : undefined;
const auditSink = database ? createPostgresAuditSink(database) : undefined;
const projectRepository = database ? new PostgresProjectRepository(database) : undefined;
const taskRepository = database ? new PostgresTaskRepository(database) : undefined;
const crmRepository = database ? new PostgresCrmRepository(database) : undefined;
const approvalRepository = database ? new PostgresApprovalRepository(database) : undefined;
const financeRepository = database ? new PostgresFinanceRepository(database) : undefined;
const hrRepository = database ? new PostgresHrRepository(database) : undefined;
const partnershipRepository = database ? new PostgresPartnershipRepository(database) : undefined;
const contractRepository = database ? new PostgresContractRepository(database) : undefined;
const notificationRepository = database ? new PostgresNotificationRepository(database) : undefined;
const catalogueRouter = createCatalogueRouter(database);
const quotationEmailConfiguredCount = [process.env.RESEND_API_KEY, process.env.EMAIL_FROM].filter(Boolean).length;
if (quotationEmailConfiguredCount !== 0 && quotationEmailConfiguredCount !== 2) throw new Error("Quotation email requires RESEND_API_KEY and EMAIL_FROM together");
const quotationEmailSender = quotationEmailConfiguredCount === 2
  ? new ResendQuotationEmailSender(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!)
  : undefined;
const publicEnquiryNotifier = quotationEmailConfiguredCount === 2
  ? new ResendPublicEnquiryNotifier(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!, process.env.ENQUIRY_NOTIFY_TO || "info@arftech.com.ng", undefined, process.env.AGRICULTURE_ENQUIRY_NOTIFY_TO || "agro@arftech.com.ng")
  : undefined;
const publicCatalogueRouter = createPublicCatalogueRouter(database, undefined, publicEnquiryNotifier);
const quotationRouter = database ? createQuotationRouter(database, quotationEmailSender) : undefined;
const orderRouter = database ? createOrderRouter(database) : undefined;
const sessionStore = database ? new PostgresWebSessionStore(database) : undefined;
const principalResolver = database ? new PostgresPrincipalResolver(database) : undefined;

const sessionAuthentication = sessionStore && principalResolver
  ? createSessionAuthenticationMiddleware({ store: sessionStore, principalResolver })
  : undefined;

const invitationRepository = database && issuer ? new PostgresInvitationRepository(database, issuer) : undefined;

const authenticationRouter = loginConfiguredCount === loginEnvironment.length && database && sessionStore && principalResolver
  ? createOidcLoginRouter({
      issuer: issuer!,
      clientId: oidcClientId!,
      clientSecret: oidcClientSecret!,
      redirectUri: process.env.OIDC_REDIRECT_URI!,
      postLoginRedirectUrl: process.env.OIDC_POST_LOGIN_REDIRECT_URL!,
      transactionStore: new PostgresOidcTransactionStore(database, process.env.OIDC_TRANSACTION_ENCRYPTION_KEY!),
      sessionStore,
      principalResolver,
      invitationAcceptance: invitationRepository,
      firstAdminBootstrap: new FirstAdminBootstrap(database),
    })
  : undefined;

const userAdministrationRouter = database && sessionStore && issuer
  ? createUserAdministrationRouter({
      repository: new PostgresUserAdministrationRepository(database, issuer),
      sessionStore,
      identityProvider: issuer,
    })
  : undefined;

const auditAdministrationRouter = database
  ? createAuditAdministrationRouter(new PostgresAuditAdministrationRepository(database))
  : undefined;

const invitationAdministrationRouter = invitationRepository
  ? createInvitationAdministrationRouter(invitationRepository, invitationEmailSender, process.env.OIDC_POST_LOGIN_REDIRECT_URL)
  : undefined;

const app = createApp(
  tokenVerifier, auditSink,
  overviewProvider, projectRepository, taskRepository,
  crmRepository, approvalRepository, financeRepository, hrRepository, partnershipRepository, contractRepository,
  database ? () => database.checkReady() : undefined, notificationRepository, sessionAuthentication,
  authenticationRouter, userAdministrationRouter, auditAdministrationRouter, invitationAdministrationRouter, catalogueRouter, publicCatalogueRouter, quotationRouter, orderRouter, inventoryAssertionBridge?.jwksRouter, inventoryAssertionBridge?.apiRouter,
);

const server = app.listen(port, "0.0.0.0", () => {
  process.stdout.write(`ARFTECH Command Centre API scaffold listening on ${port}\\n`);
  process.stdout.write(tokenVerifier ? "OIDC bearer verifier configured\\n" : "OIDC bearer verifier not configured\\n");
  process.stdout.write(database ? "PostgreSQL pool configured; readiness checks enabled\\n" : "Database not configured; readiness endpoint will return 503\\n");
  process.stdout.write(sessionAuthentication ? "Cookie sessions enabled with database-backed authorization\\n" : "Cookie sessions disabled until PostgreSQL is configured\\n");
  process.stdout.write(authenticationRouter ? "OIDC browser login and logout routes enabled\\n" : "OIDC browser login disabled until provider configuration is complete\\n");
  process.stdout.write(userAdministrationRouter ? "Super-admin user administration routes enabled\\n" : "User administration disabled until PostgreSQL and OIDC issuer are configured\\n");
  process.stdout.write(auditAdministrationRouter ? "Tenant-scoped audit administration routes enabled\\n" : "Audit administration disabled until PostgreSQL is configured\\n");
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.stdout.write(`[server] ${signal}: shutting down\\n`);
  server.close(async () => {
    try { await database?.close(); }
    finally { process.exit(0); }
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
