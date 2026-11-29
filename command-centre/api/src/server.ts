import { createApp } from "./app.js";
import { createOidcTokenVerifier } from "./security/oidc-verifier.js";
import { createDatabaseFromEnvironment } from "./database/postgres-database.js";
import { createPostgresAuditSink } from "./security/postgres-audit-sink.js";
import { PostgresWebSessionStore } from "./security/postgres-session-store.js";
import { PostgresPrincipalResolver } from "./security/postgres-principal-resolver.js";
import { createSessionAuthenticationMiddleware } from "./security/session-authentication.js";
import { PostgresProjectRepository } from "./projects/postgres-project-repository.js";
import { PostgresTaskRepository } from "./tasks/postgres-task-repository.js";
import { PostgresCrmRepository } from "./crm/postgres-crm-repository.js";
import { PostgresNotificationRepository } from "./notifications/postgres-notification-repository.js";

const port = Number(process.env.PORT ?? 10000);
const issuer = process.env.OIDC_ISSUER;
const audience = process.env.OIDC_AUDIENCE;
const jwksUrl = process.env.OIDC_JWKS_URL;

const configuredCount = [issuer, audience, jwksUrl].filter(Boolean).length;
if (configuredCount !== 0 && configuredCount !== 3) {
  throw new Error("OIDC configuration is incomplete; set OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URL together");
}

const tokenVerifier = configuredCount === 3
  ? createOidcTokenVerifier({ issuer: issuer!, audience: audience!, jwksUrl: jwksUrl! })
  : undefined;

const database = createDatabaseFromEnvironment();
const auditSink = database ? createPostgresAuditSink(database) : undefined;
const projectRepository = database ? new PostgresProjectRepository(database) : undefined;
const taskRepository = database ? new PostgresTaskRepository(database) : undefined;
const crmRepository = database ? new PostgresCrmRepository(database) : undefined;
const notificationRepository = database ? new PostgresNotificationRepository(database) : undefined;
// Browser sessions use DB-provisioned roles/scopes, never authorization claims from the ID token.
const sessionAuthentication = database && tokenVerifier
  ? createSessionAuthenticationMiddleware({
      store: new PostgresWebSessionStore(database),
      principalResolver: new PostgresPrincipalResolver(database),
    })
  : undefined;
const app = createApp(
  tokenVerifier, auditSink,
  undefined, projectRepository, taskRepository,
  crmRepository, undefined, undefined, undefined, undefined, undefined,
  database ? () => database.checkReady() : undefined, notificationRepository, sessionAuthentication,
);

const server = app.listen(port, "0.0.0.0", () => {
  process.stdout.write(`ARFTECH Command Centre API scaffold listening on ${port}\\n`);
  process.stdout.write(tokenVerifier ? "OIDC verifier configured\\n" : "Protected API disabled: OIDC identity provider not configured\\n");
  process.stdout.write(database ? "PostgreSQL pool configured; readiness checks enabled\\n" : "Database not configured; readiness endpoint will return 503\\n");
  process.stdout.write(sessionAuthentication ? "Cookie sessions enabled with database-backed authorization\\n" : "Cookie sessions disabled until OIDC and PostgreSQL are configured\\n");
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
