import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProductionReadiness } from "./production-readiness.js";

const complete = (): NodeJS.ProcessEnv => ({
  DATABASE_URL: "postgresql://arftech:secret@db.example:5432/arftech",
  OIDC_ISSUER: "https://identity.example/tenant",
  OIDC_CLIENT_ID: "arftech-command-centre",
  OIDC_CLIENT_SECRET: "do-not-print-this",
  OIDC_REDIRECT_URI: "https://command.arftech.com.ng/auth/oidc/callback",
  OIDC_POST_LOGIN_REDIRECT_URL: "https://command.arftech.com.ng/",
  OIDC_TRANSACTION_ENCRYPTION_KEY: "a".repeat(64),
  RESEND_API_KEY: "resend-secret",
  EMAIL_FROM: "ARFTECH <access@arftech.com.ng>",
  PGSSL: "true",
});

test("complete production configuration passes structural preflight without returning secrets", () => {
  const report = evaluateProductionReadiness(complete());
  assert.equal(report.status, "ready");
  assert.equal(report.readyForBrowserLogin, true);
  assert.equal(report.readyForInvitationEmail, true);
  assert.equal(JSON.stringify(report).includes("do-not-print-this"), false);
  assert.equal(JSON.stringify(report).includes("resend-secret"), false);
  assert.equal(JSON.stringify(report).includes("db.example"), false);
});

test("Google client credential aliases accepted by the runtime also pass readiness", () => {
  const env = complete();
  env.GOOGLE_CLIENT_ID = env.OIDC_CLIENT_ID;
  env.GOOGLE_CLIENT_SECRET = env.OIDC_CLIENT_SECRET;
  delete env.OIDC_CLIENT_ID;
  delete env.OIDC_CLIENT_SECRET;
  const report = evaluateProductionReadiness(env);
  assert.equal(report.readyForBrowserLogin, true);
  assert.equal(report.readyForInvitationEmail, true);
});

test("missing database and OIDC settings block browser login", () => {
  const report = evaluateProductionReadiness({});
  assert.equal(report.status, "blocked");
  assert.equal(report.readyForBrowserLogin, false);
  assert.equal(report.readyForInvitationEmail, false);
});

test("rejects cross-origin callback and post-login URL", () => {
  const env = complete();
  env.OIDC_POST_LOGIN_REDIRECT_URL = "https://arftech.com.ng/";
  const report = evaluateProductionReadiness(env);
  assert.equal(report.readyForBrowserLogin, false);
  assert.equal(report.items.find(item => item.code === "oidc_browser_login")?.ready, false);
});

test("rejects weak transaction encryption key and non-HTTPS issuer", () => {
  const weakKey = complete();
  weakKey.OIDC_TRANSACTION_ENCRYPTION_KEY = "short";
  assert.equal(evaluateProductionReadiness(weakKey).readyForBrowserLogin, false);
  const httpIssuer = complete();
  httpIssuer.OIDC_ISSUER = "http://identity.example/tenant";
  assert.equal(evaluateProductionReadiness(httpIssuer).readyForBrowserLogin, false);
});

test("email remains optional and is never marked ready when partially configured", () => {
  const env = complete();
  delete env.RESEND_API_KEY;
  const report = evaluateProductionReadiness(env);
  assert.equal(report.readyForBrowserLogin, true);
  assert.equal(report.readyForInvitationEmail, false);
  assert.equal(report.status, "ready_with_warnings");
});

test("flags PostgreSQL TLS as an operational warning", () => {
  const env = complete();
  env.PGSSL = "false";
  const report = evaluateProductionReadiness(env);
  assert.equal(report.readyForBrowserLogin, true);
  assert.equal(report.status, "ready_with_warnings");
  assert.equal(report.items.find(item => item.code === "postgres_tls")?.ready, false);
});
