import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import {
  createOidcBindingCookie,
  clearOidcBindingCookie,
  readOidcBindingCookie,
  createSessionCookie,
  clearSessionCookie,
  readSessionCookie,
} from "./session-cookies.js";
import { createOidcLoginTransaction } from "./oidc-login-transaction.js";
import type { PostgresOidcTransactionStore } from "./postgres-oidc-transaction-store.js";
import type { PostgresWebSessionStore, ActiveWebSession } from "./postgres-session-store.js";
import type { SessionPrincipalResolver } from "./session-authentication.js";
import type { InvitationAcceptanceService } from "../admin/user-invitations.js";
import type { FirstAdminBootstrap } from "./first-admin-bootstrap.js";

interface OidcDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  token_endpoint_auth_methods_supported?: string[];
}

export interface OidcLoginRouterOptions {
  issuer: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  postLoginRedirectUrl: string;
  transactionStore: Pick<PostgresOidcTransactionStore, "create" | "consume">;
  sessionStore: Pick<PostgresWebSessionStore, "create" | "revoke" | "verifyCsrf">;
  principalResolver: SessionPrincipalResolver;
  invitationAcceptance?: InvitationAcceptanceService;
  firstAdminBootstrap?: Pick<FirstAdminBootstrap, "provision">;
  fetcher?: typeof fetch;
  /** Test seam for validating signed callback tokens without a live identity provider. */
  jwksResolver?: (url: URL) => JWTVerifyGetKey;
}

function httpsUrl(value: string, name: string): URL {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048 || value.trim() !== value) {
    throw new Error(`oidc_${name}_invalid`);
  }
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(`oidc_${name}_invalid`); }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error(`oidc_${name}_must_be_https`);
  }
  return url;
}

function constantTimeEqual(left: unknown, right: unknown): boolean {
  if (typeof left !== "string" || typeof right !== "string" || left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function queryValue(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= 4_096 ? value : null;
}

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
}

function setCookies(res: Response, values: string[]): void {
  res.setHeader("Set-Cookie", values);
}

async function readJsonResponse(response: globalThis.Response, maxBytes = 65_536): Promise<Record<string, unknown>> {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > maxBytes) throw new Error("oidc_response_too_large");
  const body = await response.text();
  if (body.length > maxBytes) throw new Error("oidc_response_too_large");
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { throw new Error("oidc_invalid_json_response"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("oidc_invalid_json_response");
  }
  return parsed as Record<string, unknown>;
}

function metadataFrom(value: Record<string, unknown>, expectedIssuer: string): OidcDiscovery {
  if (value.issuer !== expectedIssuer) throw new Error("oidc_discovery_issuer_mismatch");
  const authorization = typeof value.authorization_endpoint === "string" ? value.authorization_endpoint : "";
  const token = typeof value.token_endpoint === "string" ? value.token_endpoint : "";
  const jwks = typeof value.jwks_uri === "string" ? value.jwks_uri : "";
  httpsUrl(authorization, "authorization_endpoint");
  httpsUrl(token, "token_endpoint");
  httpsUrl(jwks, "jwks_uri");
  return {
    issuer: expectedIssuer,
    authorization_endpoint: authorization,
    token_endpoint: token,
    jwks_uri: jwks,
    ...(Array.isArray(value.token_endpoint_auth_methods_supported)
      ? { token_endpoint_auth_methods_supported: value.token_endpoint_auth_methods_supported.filter((item): item is string => typeof item === "string") }
      : {}),
  };
}

export function createOidcLoginRouter(options: OidcLoginRouterOptions) {
  const issuerUrl = httpsUrl(options.issuer, "issuer");
  if (issuerUrl.search) throw new Error("oidc_issuer_must_not_contain_query");
  const redirectUrl = httpsUrl(options.redirectUri, "redirect_uri");
  const postLoginUrl = httpsUrl(options.postLoginRedirectUrl, "post_login_redirect_url");
  if (redirectUrl.origin !== postLoginUrl.origin) throw new Error("oidc_callback_and_application_must_share_origin_for_host_only_cookies");
  if (!options.clientId || options.clientId.length > 512 || options.clientId.trim() !== options.clientId ||
      !options.clientSecret || options.clientSecret.length > 4_096) {
    throw new Error("oidc_client_credentials_invalid");
  }

  const router = Router();
  const fetcher = options.fetcher ?? fetch;
  let cachedMetadata: { value: OidcDiscovery; expiresAt: number } | undefined;
  let cachedJwks: JWTVerifyGetKey | undefined;

  async function discovery(): Promise<OidcDiscovery> {
    if (cachedMetadata && cachedMetadata.expiresAt > Date.now()) return cachedMetadata.value;
    const issuerUrl = options.issuer.replace(/\/$/, "");
    const discoveryUrl = new URL(`${issuerUrl}/.well-known/openid-configuration`);
    const response = await fetcher(discoveryUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("oidc_discovery_unavailable");
    const metadata = metadataFrom(await readJsonResponse(response), options.issuer);
    cachedMetadata = { value: metadata, expiresAt: Date.now() + 5 * 60_000 };
    cachedJwks = options.jwksResolver
      ? options.jwksResolver(new URL(metadata.jwks_uri))
      : createRemoteJWKSet(new URL(metadata.jwks_uri));
    return metadata;
  }

  async function beginLogin(res: Response, invitationTokenHash?: string, returnAuthorizationUrl = false): Promise<void> {
    noStore(res);
    let stage = "provider_discovery";
    try {
      const metadata = await discovery();
      stage = "transaction_creation";
      const transaction = { ...createOidcLoginTransaction(), ...(invitationTokenHash ? { invitationTokenHash } : {}) };
      const browserBinding = randomBytes(32).toString("base64url");
      await options.transactionStore.create(transaction, browserBinding);
      stage = "authorization_redirect";
      const authorizationUrl = new URL(metadata.authorization_endpoint);
      authorizationUrl.searchParams.set("client_id", options.clientId);
      authorizationUrl.searchParams.set("response_type", "code");
      authorizationUrl.searchParams.set("response_mode", "query");
      authorizationUrl.searchParams.set("scope", "openid profile email");
      authorizationUrl.searchParams.set("redirect_uri", options.redirectUri);
      authorizationUrl.searchParams.set("state", transaction.state);
      authorizationUrl.searchParams.set("nonce", transaction.nonce);
      authorizationUrl.searchParams.set("code_challenge", transaction.codeChallenge);
      authorizationUrl.searchParams.set("code_challenge_method", "S256");
      setCookies(res, [createOidcBindingCookie(browserBinding)]);
      if (returnAuthorizationUrl) res.status(200).json({ authorizationUrl: authorizationUrl.toString() });
      else res.redirect(302, authorizationUrl.toString());
    } catch (error) {
      const diagnostic = error instanceof Error
        ? { name: error.name, message: error.message.slice(0, 160) }
        : { name: "UnknownError" };
      console.error("[oidc] login initiation failed", { stage, ...diagnostic });
      const diagnosticCode = error instanceof Error && /^oidc_[a-z0-9_]{1,80}$/.test(error.message)
        ? error.message
        : diagnostic.name.toLowerCase();
      res.status(503).json({
        error: "identity_provider_temporarily_unavailable",
        diagnostic_stage: stage,
        diagnostic_code: diagnosticCode,
      });
    }
  }

  router.get("/auth/oidc/login", async (_req: Request, res: Response) => beginLogin(res));

  router.post("/auth/oidc/invitation-login", async (req: Request, res: Response) => {
    noStore(res);
    const token = typeof req.body?.invitationToken === "string" ? req.body.invitationToken : "";
    if (!options.invitationAcceptance || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      res.status(400).json({ error: "invalid_invitation_token" });
      return;
    }
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    try {
      await beginLogin(res, tokenHash, true);
    } catch {
      res.status(503).json({ error: "identity_provider_temporarily_unavailable" });
    }
  });

  router.get("/auth/oidc/callback", async (req: Request, res: Response) => {
    noStore(res);
    const state = queryValue(req.query.state);
    const code = queryValue(req.query.code);
    const providerError = queryValue(req.query.error);
    const browserBinding = readOidcBindingCookie(req.headers.cookie);
    setCookies(res, [clearOidcBindingCookie()]);
    if (!state || !browserBinding || (!code && !providerError)) {
      res.status(400).json({ error: "invalid_oidc_callback" });
      return;
    }

    let issuedSessionToken: string | undefined;
    let callbackStage = "transaction_lookup";
    try {
      const transaction = await options.transactionStore.consume(state, browserBinding);
      if (!transaction) {
        res.status(400).json({ error: "invalid_or_expired_oidc_transaction" });
        return;
      }
      if (providerError || !code) {
        res.status(401).json({ error: "identity_provider_sign_in_denied" });
        return;
      }

      callbackStage = "provider_discovery";
      const metadata = await discovery();
      const supportedAuthMethods = metadata.token_endpoint_auth_methods_supported;
      // Respect the provider metadata order. Google advertises client_secret_post first
      // and documents client_id/client_secret in the form body; preferring Basic here
      // omitted those required body parameters and caused invalid_request at token exchange.
      const authMethod = supportedAuthMethods
        ? supportedAuthMethods.find((method) => method === "client_secret_post" || method === "client_secret_basic") ?? null
        : "client_secret_basic";
      if (!authMethod) throw new Error("oidc_client_auth_method_not_supported");
      const form = new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: options.redirectUri,
        code_verifier: transaction.codeVerifier,
      });
      const headers: Record<string, string> = {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      };
      if (authMethod === "client_secret_basic") {
        const basicCredentials = Buffer.from(new URLSearchParams({
          client_id: options.clientId,
          client_secret: options.clientSecret,
        }).toString(), "utf8").toString("base64");
        headers.Authorization = `Basic ${basicCredentials}`;
      } else {
        form.set("client_id", options.clientId);
        form.set("client_secret", options.clientSecret);
      }
      callbackStage = "authorization_code_exchange";
      const tokenResponse = await fetcher(metadata.token_endpoint, {
        method: "POST",
        headers,
        body: form,
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
      if (!tokenResponse.ok) {
        let providerDiagnostic: { error?: string; error_description?: string } = {};
        try {
          const body = await readJsonResponse(tokenResponse);
          providerDiagnostic = {
            ...(typeof body.error === "string" ? { error: body.error.slice(0, 80) } : {}),
            ...(typeof body.error_description === "string" ? { error_description: body.error_description.slice(0, 160) } : {}),
          };
        } catch {
          providerDiagnostic = {};
        }
        console.error("[oidc] token endpoint rejected code exchange", {
          status: tokenResponse.status,
          ...providerDiagnostic,
        });
        throw new Error("oidc_code_exchange_failed");
      }
      callbackStage = "id_token_validation";
      const tokenBody = await readJsonResponse(tokenResponse);
      const idToken = typeof tokenBody.id_token === "string" ? tokenBody.id_token : "";
      if (!idToken || idToken.length > 16_384 || !cachedJwks) throw new Error("oidc_id_token_missing");

      const { payload } = await jwtVerify(idToken, cachedJwks, {
        issuer: options.issuer,
        audience: options.clientId,
        algorithms: ["RS256", "ES256"],
        requiredClaims: ["sub", "iss", "aud", "exp", "iat", "nonce"],
        maxTokenAge: "10m",
        clockTolerance: 5,
      });
      const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
      if ((audiences.length > 1 && payload.azp !== options.clientId) ||
          (payload.azp !== undefined && payload.azp !== options.clientId) ||
          !constantTimeEqual(payload.nonce, transaction.nonce) ||
          typeof payload.sub !== "string" || payload.sub.length === 0 ||
          payload.sub.length > 255 || payload.sub.trim() !== payload.sub) {
        throw new Error("oidc_id_token_claims_invalid");
      }

      callbackStage = "organisation_identity_resolution";
      if (transaction.invitationTokenHash) {
        const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
        const emailVerified = payload.email_verified === true;
        const displayName = typeof payload.name === "string" && payload.name.trim().length > 0
          ? payload.name.trim().slice(0, 160)
          : email;
        if (!emailVerified || !email || email.length > 320 || !options.invitationAcceptance) {
          res.status(403).json({ error: "verified_invitation_email_required" });
          return;
        }
        const accepted = await options.invitationAcceptance.acceptByTokenHash(
          transaction.invitationTokenHash, payload.sub, email, displayName,
        );
        if (!accepted) {
          res.status(403).json({ error: "invitation_invalid_expired_or_email_mismatch" });
          return;
        }
      }

      // Resolve the provisioned platform identity before creating a session.
      // web_sessions has a foreign key to platform_users, so attempting to
      // create the session first fails for identities that are not provisioned.
      const activeSession: ActiveWebSession = {
        identityProvider: options.issuer,
        identitySubject: payload.sub,
        expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      };
      let principal = await options.principalResolver.resolve(activeSession);
      if (!principal && options.firstAdminBootstrap) {
        const verifiedEmail = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
        const emailVerified = payload.email_verified === true;
        const displayName = typeof payload.name === "string" && payload.name.trim()
          ? payload.name.trim().slice(0, 160)
          : verifiedEmail;
        if (emailVerified && verifiedEmail === "arftechlimited@gmail.com") {
          await options.firstAdminBootstrap.provision({
            identityProvider: options.issuer,
            identitySubject: payload.sub,
            email: verifiedEmail,
            emailVerified,
            displayName,
          });
          principal = await options.principalResolver.resolve(activeSession);
        }
      }
      if (!principal || principal.subject !== payload.sub) {
        res.status(403).json({ error: "account_not_provisioned" });
        return;
      }

      callbackStage = "session_creation";
      const session = await options.sessionStore.create({
        identityProvider: options.issuer,
        identitySubject: payload.sub,
      });
      issuedSessionToken = session.sessionToken;

      callbackStage = "session_cookie_issue";
      setCookies(res, [
        clearOidcBindingCookie(),
        createSessionCookie(session.sessionToken, session.expiresAt),
        `__Host-arftech_csrf=${session.csrfToken}; Path=/; Max-Age=${Math.max(0, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000))}; Secure; SameSite=Lax`,
      ]);
      res.redirect(303, options.postLoginRedirectUrl);
    } catch (error) {
      const diagnostic = error instanceof Error
        ? { name: error.name, message: error.message.slice(0, 160) }
        : { name: "UnknownError" };
      console.error("[oidc] callback failed", diagnostic);
      if (issuedSessionToken) {
        try { await options.sessionStore.revoke(issuedSessionToken, "oidc_callback_failed"); } catch { /* fail closed */ }
      }
      const diagnosticCode = error instanceof Error && /^oidc_[a-z0-9_]{1,80}$/.test(error.message)
        ? error.message
        : "callback_operation_failed";
      res.status(401).json({
        error: "oidc_authentication_failed",
        diagnostic_stage: callbackStage,
        diagnostic_code: diagnosticCode,
      });
    }
  });

  router.post("/auth/logout", async (req: Request, res: Response) => {
    noStore(res);
    const sessionToken = readSessionCookie(req.headers.cookie);
    const csrfToken = req.header("x-csrf-token");
    try {
      if (!sessionToken || !csrfToken || !(await options.sessionStore.verifyCsrf(sessionToken, csrfToken))) {
        res.status(403).json({ error: "csrf_validation_failed" });
        return;
      }
      await options.sessionStore.revoke(sessionToken, "user_logout");
      setCookies(res, [
        clearSessionCookie(),
        "__Host-arftech_csrf=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; SameSite=Lax",
        clearOidcBindingCookie(),
      ]);
      res.status(204).end();
    } catch {
      res.status(503).json({ error: "logout_temporarily_unavailable" });
    }
  });

  return router;
}
