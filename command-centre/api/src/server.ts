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
import { createServicePricingRouter, createInternalServicePricingRouter } from "./pricing/service-pricing-router.js";
import { createInternalIdFinderPricingRouter } from "./pricing/idfinder-pricing-publisher-router.js";
import { createIdFinderPublisherDatabase } from "./pricing/idfinder-publisher-database.js";
import { createStoreFulfilmentRouter } from "./store-fulfilment/routes.js";
import { createCatalogueStockReservationRouter } from "./catalogue/stock-reservations.js";
import { createGuestStoreCheckoutRouter } from "./store-guest-checkout/routes.js";
import { ResendGuestStoreReceiptSender } from "./store-guest-checkout/receipt-email.js";
import { ResendDigitalServiceReceiptSender } from "./store-guest-checkout/digital-service-receipt-email.js";
import { createProviderAccountsRouter } from "./providers/provider-accounts-router.js";
import { createSupplierCatalogueRouter } from "./providers/supplier-catalogue-router.js";
import { createAirtimeDataPricingRouter, createInternalAirtimeDataPricingRouter } from "./pricing/airtime-data-pricing-router.js";
import { createCustomerShippingAddressesRouter } from "./customer-addresses/routes.js";
import { getCustomerAddressPlatformFetch, getPublicEnquiryFetch, getPromotionalMediaBucket } from "./runtime-bindings.js";
import { createArewaReadinessRouter } from "./arewa-readiness/routes.js";
import { createPromotionalAdminRouter, createPublicPromotionalPostsRouter } from "./promotional-posts/routes.js";
import { dispatchPendingPromotionalCampaigns } from "./promotional-posts/campaign-outbox.js";
import { dispatchPendingCustomerProductNotifications } from "./catalogue/product-notification-outbox.js";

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
const emailConfigured = emailConfiguredCount === 2;
if (emailConfiguredCount === 1) {
  console.warn("ARFTECH email delivery is disabled until RESEND_API_KEY and EMAIL_FROM are both configured");
}
if (emailConfigured && loginConfiguredCount !== loginEnvironment.length) {
  console.warn("ARFTECH invitation emails are disabled until the complete OIDC browser-login configuration is available");
}
const invitationEmailSender = emailConfigured && loginConfiguredCount === loginEnvironment.length
  ? new ResendInvitationEmailSender(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!)
  : undefined;

const database = createDatabaseFromEnvironment();
// ID Finder tariff publication must never use the shared Command Centre/Store database login.
// Missing dedicated credentials leave the private feed unavailable (503), with no fallback.
const idFinderPublisherDatabase = createIdFinderPublisherDatabase();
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
const quotationEmailSender = emailConfigured
  ? new ResendQuotationEmailSender(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!)
  : undefined;
const publicEnquiryNotifier = emailConfigured
  ? new ResendPublicEnquiryNotifier(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!, process.env.ENQUIRY_NOTIFY_TO || "info@arftech.com.ng", getPublicEnquiryFetch(), process.env.AGRICULTURE_ENQUIRY_NOTIFY_TO || "agro@arftech.com.ng")
  : undefined;
const catalogueRouter = createCatalogueRouter(database, publicEnquiryNotifier);
const publicCatalogueRouter = createPublicCatalogueRouter(database, undefined, publicEnquiryNotifier);
const quotationRouter = database ? createQuotationRouter(database, quotationEmailSender) : undefined;
const orderRouter = database ? createOrderRouter(database) : undefined;
const servicePricingRouter = createServicePricingRouter(database, undefined, process.env.SOLE_SUPER_ADMIN_APPROVAL_SUBJECT);
const internalPricingRouter = createInternalServicePricingRouter(database, process.env.SERVICE_PRICING_SYNC_SECRET);
const internalIdFinderPricingRouter = createInternalIdFinderPricingRouter(
  idFinderPublisherDatabase,
  process.env.IDFINDER_PRICING_SYNC_SECRET,
  process.env.IDFINDER_TARIFF_SIGNING_PRIVATE_KEY?.replace(/\\n/g, "\n"),
);
const storeFulfilmentRouter = createStoreFulfilmentRouter({
  platformApiBaseUrl: process.env.ARFTECH_PLATFORM_API_BASE_URL,
  // The stock-service secret is already shared by the Platform API and native Command Centre Worker.
  // Use it only as a fallback when a dedicated Store operations secret is not provisioned.
  operationsSecret: process.env.STORE_OPERATIONS_SECRET || process.env.INTERNAL_STOCK_SERVICE_SECRET,
  database,
});
const stockReservationRouter = createCatalogueStockReservationRouter(
  database, process.env.INTERNAL_STOCK_SERVICE_SECRET,
);
const guestStoreReceiptSender = emailConfigured
  ? new ResendGuestStoreReceiptSender(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!)
  : undefined;
const digitalServiceReceiptSender = emailConfigured
  ? new ResendDigitalServiceReceiptSender(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!)
  : undefined;
const guestStoreCheckoutRouter = createGuestStoreCheckoutRouter(database, guestStoreReceiptSender, process.env.INTERNAL_STOCK_SERVICE_SECRET, digitalServiceReceiptSender);
const providerAccountsRouter = createProviderAccountsRouter(process.env.PAYSTACK_SECRET_KEY, process.env.AREWA_API_KEY);
const supplierCatalogueRouter = createSupplierCatalogueRouter(process.env.AREWA_API_KEY);
// Keep the one-shot super-admin SME Data catalogue sync on the native Command Centre Worker.
const airtimeDataPricingRouter = createAirtimeDataPricingRouter(database, process.env.SERVICE_PRICING_SYNC_SECRET, getPublicEnquiryFetch() ?? fetch);
const internalAirtimeDataPricingRouter = createInternalAirtimeDataPricingRouter(database, process.env.SERVICE_PRICING_SYNC_SECRET);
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
      // Use the Worker-native fetch captured before the Node HTTP adapter starts.
      // The Node-compatible global fetch can throw TypeError during external OIDC discovery.
      fetcher: getPublicEnquiryFetch() ?? fetch,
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

const customerShippingAddressesRouter = createCustomerShippingAddressesRouter({
  platformApiBaseUrl: "https://platform.internal",
  serviceSecret: process.env.CUSTOMER_ADDRESSES_ADMIN_SECRET,
  auditSink,
  fetcher: getCustomerAddressPlatformFetch(),
});

const promotionalAdminRouter = createPromotionalAdminRouter(database, getPromotionalMediaBucket(), process.env.PROMOTIONAL_MEDIA_PUBLIC_BASE_URL || "https://media.arftech.com.ng");
const publicPromotionalRouter = createPublicPromotionalPostsRouter(database);

const arewaReadinessRouter = createArewaReadinessRouter({
  platformApiBaseUrl: "https://platform.internal",
  serviceSecret: process.env.AREWA_READINESS_ADMIN_SECRET,
  auditSink,
  fetcher: getCustomerAddressPlatformFetch(),
});

const invitationAdministrationRouter = invitationRepository
  ? createInvitationAdministrationRouter(invitationRepository, invitationEmailSender, process.env.OIDC_POST_LOGIN_REDIRECT_URL)
  : undefined;

const app = createApp(
  tokenVerifier, auditSink,
  overviewProvider, projectRepository, taskRepository,
  crmRepository, approvalRepository, financeRepository, hrRepository, partnershipRepository, contractRepository,
  database ? () => database.checkReady() : undefined, notificationRepository, sessionAuthentication,
  authenticationRouter, userAdministrationRouter, auditAdministrationRouter, invitationAdministrationRouter, catalogueRouter, publicCatalogueRouter, quotationRouter, orderRouter, servicePricingRouter, internalPricingRouter, storeFulfilmentRouter, stockReservationRouter, guestStoreCheckoutRouter, providerAccountsRouter, supplierCatalogueRouter, airtimeDataPricingRouter, internalAirtimeDataPricingRouter, customerShippingAddressesRouter, arewaReadinessRouter, promotionalAdminRouter, publicPromotionalRouter, internalIdFinderPricingRouter,
);

const onListening = () => {
  process.stdout.write(`ARFTECH Command Centre API scaffold listening on ${port}\\n`);
  process.stdout.write(tokenVerifier ? "OIDC bearer verifier configured\\n" : "OIDC bearer verifier not configured\\n");
  process.stdout.write(database ? "PostgreSQL pool configured; readiness checks enabled\\n" : "Database not configured; readiness endpoint will return 503\\n");
  process.stdout.write(sessionAuthentication ? "Cookie sessions enabled with database-backed authorization\\n" : "Cookie sessions disabled until PostgreSQL is configured\\n");
  process.stdout.write(authenticationRouter ? "OIDC browser login and logout routes enabled\\n" : "OIDC browser login disabled until provider configuration is complete\\n");
  process.stdout.write(userAdministrationRouter ? "Super-admin user administration routes enabled\\n" : "User administration disabled until PostgreSQL and OIDC issuer are configured\\n");
  process.stdout.write(auditAdministrationRouter ? "Tenant-scoped audit administration routes enabled\\n" : "Audit administration disabled until PostgreSQL is configured\\n");
};

// Cloudflare Workers supports the Node HTTP server listen(port) form; the
// host overload is retained for conventional Node.js deployments.
export const server = process.env.CLOUDFLARE_WORKER === "true"
  ? app.listen(port, onListening)
  : app.listen(port, "0.0.0.0", onListening);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.stdout.write(`[server] ${signal}: shutting down\\n`);
  server.close(async () => {
    try {
      await Promise.all([database?.close(), idFinderPublisherDatabase?.close()]);
    }
    finally { process.exit(0); }
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

// Workers own isolate lifecycle; Node process signal handlers and explicit
// process.exit() shutdowns are only registered in the long-running Render runtime.
if (process.env.CLOUDFLARE_WORKER !== "true") {
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

// Deployment trigger for the approved SME Data pricing-sync CSRF fix (PR #403).

export async function dispatchPromotionalCampaignOutbox(): Promise<{ enqueued: number; sent: number; deferred: number }> {
  if (!database) return { enqueued: 0, sent: 0, deferred: 0 };
  return dispatchPendingPromotionalCampaigns(database, getCustomerAddressPlatformFetch() ?? getPublicEnquiryFetch() ?? fetch, process.env.PROMOTIONAL_CAMPAIGNS_ADMIN_SECRET, process.env.ARFTECH_PLATFORM_API_BASE_URL || "https://api.arftech.com.ng", 25);
}


export async function dispatchCustomerProductNotificationOutbox(): Promise<{ sent: number; deferred: number }> {
  if (!database) return { sent: 0, deferred: 0 };
  return dispatchPendingCustomerProductNotifications(
    database,
    getCustomerAddressPlatformFetch() ?? getPublicEnquiryFetch() ?? fetch,
    process.env.PROMOTIONAL_CAMPAIGNS_ADMIN_SECRET,
    process.env.ARFTECH_PLATFORM_API_BASE_URL || "https://api.arftech.com.ng",
    25,
  );
}
