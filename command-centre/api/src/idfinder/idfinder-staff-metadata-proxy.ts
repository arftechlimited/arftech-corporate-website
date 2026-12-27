import { randomUUID } from "node:crypto";
import { Router, type Request, type Response as ExpressResponse } from "express";
import { requireAuthenticated } from "../security/authorization.js";
import { createIdFinderStaffAssertion } from "../security/idfinder-staff-assertion.js";

const UPSTREAM_TIMEOUT_MS = 8_000;
const MAX_UPSTREAM_RESPONSE_BYTES = 65_536;
const UPSTREAM_URL = "https://platform.internal/api/internal/idfinder/staff/authorize";
const ASSERTION_HEADER = "x-arftech-idfinder-staff-assertion";

const PERMISSIONS = {
  "policy.read": "idfinder.policy.read",
  "workflow_metadata.read": "idfinder.workflow_metadata.read",
  "consent_support.read": "idfinder.consent_support.read",
} as const;

export type IdFinderStaffMetadataAction =
  | { action: "policy.read" }
  | { action: "workflow_metadata.read" | "consent_support.read"; customerSubject: string; service: "nin" | "bvn" };

export function parseIdFinderStaffMetadataAction(value: unknown): IdFinderStaffMetadataAction | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (body.action === "policy.read") {
    return Object.keys(body).length === 1 ? { action: "policy.read" } : null;
  }
  if (body.action !== "workflow_metadata.read" && body.action !== "consent_support.read") return null;
  if (Object.keys(body).some((key) => !["action", "customerSubject", "service"].includes(key))) return null;
  if (typeof body.customerSubject !== "string" || !body.customerSubject.trim() ||
      body.customerSubject.trim() !== body.customerSubject || body.customerSubject.length > 160 ||
      (body.service !== "nin" && body.service !== "bvn")) return null;
  return {
    action: body.action,
    customerSubject: body.customerSubject,
    service: body.service,
  };
}

async function readBoundedJson(response: globalThis.Response): Promise<Record<string, unknown> | null> {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:\s*;|$)/i.test(contentType)) return null;
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_UPSTREAM_RESPONSE_BYTES) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_UPSTREAM_RESPONSE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function safeAuthorizationResult(
  payload: Record<string, unknown>,
  action: IdFinderStaffMetadataAction,
  requestId: string,
): Record<string, unknown> | null {
  const permission = PERMISSIONS[action.action];
  if (payload.allowed !== true && payload.allowed !== false) return null;
  if (payload.action !== action.action || payload.permission !== permission || payload.requestId !== requestId) return null;
  const result: Record<string, unknown> = {
    allowed: payload.allowed,
    action: action.action,
    permission,
    requestId,
  };
  if (payload.allowed === false) {
    if (typeof payload.reason !== "string" || !["grant_missing", "consent_inactive", "consent_record_missing"].includes(payload.reason)) return null;
    result.reason = payload.reason;
    return result;
  }
  if (action.action !== "policy.read") {
    if (payload.customerSubject !== action.customerSubject || payload.service !== action.service) return null;
    result.customerSubject = action.customerSubject;
    result.service = action.service;
  }
  if (action.action === "consent_support.read") {
    if (payload.consentState !== "active" && payload.consentState !== "inactive") return null;
    result.consentState = payload.consentState;
  }
  return result;
}

/**
 * Authenticated, metadata-only proxy. It fails closed unless the Platform API
 * service binding, dedicated signing key, and independent service credential
 * are configured. No provider operation or identity value is accepted or returned.
 */
export function createIdFinderStaffMetadataProxyRouter(options: {
  platformFetch?: typeof fetch;
  privateKeyPem?: string;
  internalServiceSecret?: string;
}) {
  const router = Router();
  router.post("/", requireAuthenticated, async (req: Request, res: ExpressResponse) => {
    res.setHeader("Cache-Control", "no-store");
    const action = parseIdFinderStaffMetadataAction(req.body);
    if (!action) {
      res.status(400).json({ error: "invalid_idfinder_staff_metadata_action" });
      return;
    }
    const principal = req.principal;
    if (!principal || !options.platformFetch || !options.privateKeyPem ||
        typeof options.internalServiceSecret !== 'string' || options.internalServiceSecret.length < 32 || options.internalServiceSecret.length > 512) {
      res.status(503).json({ error: "idfinder_staff_proxy_unavailable" });
      return;
    }
    const assertion = await createIdFinderStaffAssertion(principal, options.privateKeyPem);
    if (!assertion) {
      res.status(503).json({ error: "idfinder_staff_proxy_unavailable" });
      return;
    }
    const requestId = randomUUID();
    try {
      const upstream = await options.platformFetch(new Request(UPSTREAM_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [ASSERTION_HEADER]: assertion,
          'x-arftech-idfinder-service-secret': options.internalServiceSecret,
        },
        body: JSON.stringify({ ...action, requestId }),
        redirect: "error",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      }));
      const payload = await readBoundedJson(upstream);
      if (!payload) {
        res.status(502).json({ error: "idfinder_staff_upstream_invalid_response", requestId });
        return;
      }
      const safeResult = safeAuthorizationResult(payload, action, requestId);
      if (!safeResult) {
        res.status(502).json({ error: "idfinder_staff_upstream_contract_mismatch", requestId });
        return;
      }
      res.status(upstream.status).json(safeResult);
    } catch {
      res.status(503).json({ error: "idfinder_staff_proxy_unavailable", requestId });
    }
  });
  return router;
}
