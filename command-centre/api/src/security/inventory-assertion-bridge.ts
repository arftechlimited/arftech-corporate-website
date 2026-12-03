import { createPrivateKey, createPublicKey, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { SignJWT, type JWK } from "jose";
import { requireAnyRole } from "./authorization.js";
import type { AuthenticatedPrincipal } from "./principal.js";
import { readSessionCookie } from "./session-cookies.js";

export interface InventoryAssertionConfig {
  issuer: string;
  audience: string;
  keyId: string;
  privateKeyPem: string;
  apiBaseUrl: string;
}

function httpsUrl(value: string, label: string): URL {
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error(`inventory_${label}_invalid`); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash ||
      parsed.search || parsed.toString().length > 2048) {
    throw new Error(`inventory_${label}_must_be_https`);
  }
  return parsed;
}

export function createInventoryAssertionBridge(config: InventoryAssertionConfig, fetchImpl: typeof fetch = fetch) {
  if (!config.issuer || !config.audience || !config.keyId || !config.privateKeyPem ||
      config.keyId.length > 128 || config.audience.length > 512) {
    throw new Error("inventory_assertion_configuration_incomplete");
  }
  const issuer = httpsUrl(config.issuer, "issuer").toString().replace(/\/$/u, "");
  const apiBaseUrl = httpsUrl(config.apiBaseUrl, "api_url").toString().replace(/\/$/u, "");
  const privateKey = createPrivateKey(config.privateKeyPem);
  if (privateKey.asymmetricKeyType !== "rsa" ||
      (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new Error("inventory_assertion_key_must_be_rsa_2048_or_stronger");
  }
  const publicKey = createPublicKey(privateKey);
  const publicJwk = publicKey.export({ format: "jwk" }) as JWK;
  publicJwk.kid = config.keyId;
  publicJwk.use = "sig";
  publicJwk.alg = "RS256";

  async function assertion(principal: AuthenticatedPrincipal): Promise<string> {
    if (!principal.organisationId || !principal.subject || !principal.roles.includes("super_admin")) {
      throw new Error("inventory_super_admin_required");
    }
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      roles: ["super_admin"],
      organisation_id: principal.organisationId,
    })
      .setProtectedHeader({ alg: "RS256", kid: config.keyId, typ: "JWT" })
      .setIssuer(issuer)
      .setAudience(config.audience)
      .setSubject(principal.subject)
      .setIssuedAt(now)
      .setExpirationTime(now + 60)
      .setJti(randomUUID())
      .sign(privateKey);
  }

  async function proxy(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1], path: string, method: "GET" | "POST") {
    if (!req.sessionAuthenticated || !readSessionCookie(req.headers.cookie)) {
      res.status(401).json({ error: "cookie_session_required" });
      return;
    }
    const principal = req.principal;
    if (!principal?.roles.includes("super_admin")) {
      res.status(principal ? 403 : 401).json({ error: principal ? "insufficient_permission" : "authentication_required" });
      return;
    }
    try {
      const token = await assertion(principal);
      const url = new URL(path, apiBaseUrl + "/");
      if (method === "GET" && typeof req.query.limit === "string") url.searchParams.set("limit", req.query.limit);
      const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: "application/json" };
      let body: string | undefined;
      if (method === "POST") {
        headers["content-type"] = "application/json";
        const input = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
        body = JSON.stringify({
          product_id: input.product_id,
          quantity_delta: input.quantity_delta,
          reference: input.reference,
          reason: input.reason,
        });
      }
      const upstream = await fetchImpl(url, {
        method, headers, ...(body ? { body } : {}),
        redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      const raw = await upstream.json().catch(() => null) as Record<string, unknown> | null;
      if (!upstream.ok) {
        const safeError = typeof raw?.error === "string" && /^[a-z0-9_]{1,80}$/u.test(raw.error)
          ? raw.error : "inventory_service_error";
        res.status(upstream.status).json({ error: safeError });
        return;
      }
      res.status(upstream.status).json(raw ?? { status: "ok" });
    } catch {
      res.status(503).json({ error: "inventory_service_temporarily_unavailable" });
    }
  }

  const jwksRouter = Router();
  jwksRouter.get("/.well-known/arftech-inventory-jwks.json", async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.setHeader("Content-Type", "application/jwk-set+json");
    res.status(200).json({ keys: [publicJwk] });
  });

  const apiRouter = Router();
  apiRouter.post("/internal/inventory/adjustments", requireAnyRole("super_admin"),
    (req, res) => { void proxy(req, res, "/internal/inventory/adjustments", "POST"); });
  apiRouter.get("/internal/inventory/reconciliation", requireAnyRole("super_admin"),
    (req, res) => { void proxy(req, res, "/internal/inventory/reconciliation", "GET"); });
  apiRouter.get("/internal/inventory/:productId/movements", requireAnyRole("super_admin"), (req, res) => {
    if (typeof req.params.productId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(req.params.productId)) {
      res.status(400).json({ error: "invalid_product_id" });
      return;
    }
    void proxy(req, res, `/internal/inventory/${req.params.productId}/movements`, "GET");
  });
  return { jwksRouter, apiRouter };
}
