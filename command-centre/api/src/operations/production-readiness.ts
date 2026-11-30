export type ReadinessSeverity = "blocker" | "warning";
export interface ReadinessItem {
  code: string;
  severity: ReadinessSeverity;
  ready: boolean;
  message: string;
}
export interface ReadinessReport {
  status: "blocked" | "ready_with_warnings" | "ready";
  items: ReadinessItem[];
  readyForBrowserLogin: boolean;
  readyForInvitationEmail: boolean;
}

/** Safe configuration preflight: reports names/status only, never values or secret material. */
export function evaluateProductionReadiness(env: NodeJS.ProcessEnv): ReadinessReport {
  const items: ReadinessItem[] = [];
  const add = (code: string, severity: ReadinessSeverity, ready: boolean, message: string) =>
    items.push({ code, severity, ready, message });

  const database = env.DATABASE_URL?.trim() ?? "";
  let databaseValid = false;
  if (database) {
    try {
      const parsed = new URL(database);
      databaseValid = (parsed.protocol === "postgres:" || parsed.protocol === "postgresql:") &&
        Boolean(parsed.hostname) && Boolean(parsed.username) && Boolean(parsed.password);
    } catch { /* invalid connection string */ }
  }
  add("database_url", "blocker", databaseValid, databaseValid
    ? "PostgreSQL connection string is present and structurally valid."
    : "Set DATABASE_URL to a valid PostgreSQL connection string.");

  const issuer = env.OIDC_ISSUER ?? "";
  // Match server.ts: Google-prefixed client credentials are supported aliases.
  const clientId = env.OIDC_CLIENT_ID || env.GOOGLE_CLIENT_ID || "";
  const clientSecret = env.OIDC_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET || "";
  const callback = env.OIDC_REDIRECT_URI ?? "";
  const postLogin = env.OIDC_POST_LOGIN_REDIRECT_URL ?? "";
  const encryptionKey = env.OIDC_TRANSACTION_ENCRYPTION_KEY ?? "";
  const oidcValues = [issuer, clientId, clientSecret, callback, postLogin, encryptionKey];
  const oidcAny = oidcValues.some(Boolean);
  const oidcAll = oidcValues.every(Boolean);
  let oidcValid = false;
  if (oidcAll) {
    try {
      const issuerUrl = new URL(issuer);
      const callbackUrl = new URL(callback);
      const postLoginUrl = new URL(postLogin);
      oidcValid = issuerUrl.protocol === "https:" && !issuerUrl.username && !issuerUrl.password &&
        !issuerUrl.search && !issuerUrl.hash &&
        callbackUrl.protocol === "https:" && !callbackUrl.username && !callbackUrl.password && !callbackUrl.hash &&
        postLoginUrl.protocol === "https:" && !postLoginUrl.username && !postLoginUrl.password && !postLoginUrl.hash &&
        callbackUrl.origin === postLoginUrl.origin &&
        clientId.trim() === clientId && clientId.length <= 512 &&
        clientSecret.length <= 4096 && /^[0-9a-fA-F]{64}$/.test(encryptionKey);
    } catch { oidcValid = false; }
  }
  add("oidc_browser_login", "blocker", oidcValid, oidcValid
    ? "OIDC browser-login settings are structurally valid and callback/application origins match."
    : oidcAny
      ? "Complete and validate OIDC_ISSUER, OIDC_CLIENT_ID (or GOOGLE_CLIENT_ID), OIDC_CLIENT_SECRET (or GOOGLE_CLIENT_SECRET), OIDC_REDIRECT_URI, OIDC_POST_LOGIN_REDIRECT_URL and a 32-byte hex OIDC_TRANSACTION_ENCRYPTION_KEY."
      : "Configure the six OIDC browser-login settings before enabling sign-in.");

  const emailKey = env.RESEND_API_KEY ?? "";
  const emailFrom = env.EMAIL_FROM ?? "";
  const emailAny = Boolean(emailKey || emailFrom);
  const emailValid = Boolean(emailKey && emailFrom && oidcValid);
  add("invitation_email", "warning", emailValid, emailValid
    ? "Resend sender settings are present; verify the sender domain and perform a controlled delivery test."
    : emailAny
      ? "Set both RESEND_API_KEY and EMAIL_FROM and complete OIDC browser-login configuration."
      : "Invitation email is not configured; authenticated administrators can use the one-time manual delivery fallback.");

  const bearerIssuer = env.OIDC_ISSUER ?? "";
  const bearerAudience = env.OIDC_AUDIENCE ?? "";
  const jwks = env.OIDC_JWKS_URL ?? "";
  const bearerAny = Boolean(bearerAudience || jwks);
  let bearerValid = false;
  if (bearerAny && bearerIssuer && bearerAudience && jwks) {
    try { bearerValid = new URL(bearerIssuer).protocol === "https:" && new URL(jwks).protocol === "https:" && bearerAudience.trim() === bearerAudience; }
    catch { bearerValid = false; }
  }
  add("oidc_bearer_verification", "warning", !bearerAny || bearerValid, bearerValid
    ? "Optional bearer-token verification settings are present."
    : bearerAny ? "If bearer verification is required, set OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URL together with HTTPS endpoints."
      : "Bearer-token verification is not configured; cookie-based OIDC sessions remain the intended browser flow.");

  const ssl = env.PGSSL ?? "false";
  add("postgres_tls", "warning", ssl === "true", ssl === "true"
    ? "PostgreSQL TLS is enabled with certificate verification."
    : "Set PGSSL=true for production PostgreSQL connections when the provider supports verified TLS.");

  const blockers = items.some(item => item.severity === "blocker" && !item.ready);
  const warnings = items.some(item => item.severity === "warning" && !item.ready);
  return {
    status: blockers ? "blocked" : warnings ? "ready_with_warnings" : "ready",
    items,
    readyForBrowserLogin: databaseValid && oidcValid,
    readyForInvitationEmail: databaseValid && oidcValid && emailValid,
  };
}
