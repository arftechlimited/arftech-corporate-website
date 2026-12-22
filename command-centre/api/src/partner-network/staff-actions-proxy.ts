import { Router, type Request, type Response as ExpressResponse } from "express";
import { requireAuthenticated, requireAnyRole } from "../security/authorization.js";
import { createPartnerStaffAssertion } from "../security/partner-network-staff-assertion.js";

const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_UPSTREAM_RESPONSE_BYTES = 1_048_576;

async function readBoundedResponseText(response: globalThis.Response): Promise<string | null> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_UPSTREAM_RESPONSE_BYTES) return null;
  if (!response.body) return "";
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
  return new TextDecoder().decode(bytes);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PartnerStaffActionBody =
  | { action: "application.read"; targetTerritoryId: string }
  | { action: "application.review"; targetTerritoryId: string; applicationId: string; decision: "approve" | "reject"; reason: string };

export function parsePartnerStaffActionBody(value: unknown): PartnerStaffActionBody | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (body.action === "application.read") {
    if (Object.keys(body).some((key) => !["action", "targetTerritoryId"].includes(key)) ||
        typeof body.targetTerritoryId !== "string" || !UUID_PATTERN.test(body.targetTerritoryId)) return null;
    return { action: "application.read", targetTerritoryId: body.targetTerritoryId };
  }
  if (body.action === "application.review") {
    if (Object.keys(body).some((key) => !["action", "targetTerritoryId", "applicationId", "decision", "reason"].includes(key)) ||
        typeof body.targetTerritoryId !== "string" || !UUID_PATTERN.test(body.targetTerritoryId) ||
        typeof body.applicationId !== "string" || !UUID_PATTERN.test(body.applicationId) ||
        (body.decision !== "approve" && body.decision !== "reject") ||
        typeof body.reason !== "string" || body.reason.trim() !== body.reason ||
        body.reason.length < 8 || body.reason.length > 1000) return null;
    return {
      action: "application.review",
      targetTerritoryId: body.targetTerritoryId,
      applicationId: body.applicationId,
      decision: body.decision,
      reason: body.reason,
    };
  }
  return null;
}

/**
 * Server-only proxy factory. Private Super Admin review is permitted while the
 * public Partner Network portal is disabled; partner-facing actions stay gated.
 * Keep this router unmounted until the Platform endpoint contract and private
 * service-binding path are approved. Browser input supplies an action only;
 * identity is taken from req.principal.
 */
export function createPartnerStaffActionsProxyRouter(options: {
  platformFetch?: typeof fetch;
  privateKeyPem?: string;
}) {
  const router = Router();
  router.post(
    "/",
    requireAuthenticated,
    requireAnyRole("super_admin"),
    async (req: Request, res: ExpressResponse) => {
      res.setHeader("Cache-Control", "no-store");
      const body = parsePartnerStaffActionBody(req.body);
      if (!body) {
        res.status(400).json({ error: "invalid_partner_staff_action" });
        return;
      }
      if (!options.platformFetch || !options.privateKeyPem) {
        res.setHeader("Cache-Control", "no-store");
        res.status(503).json({ error: "partner_staff_proxy_unavailable" });
        return;
      }
      const assertion = await createPartnerStaffAssertion(req.principal!, options.privateKeyPem);
      if (!assertion) {
        res.setHeader("Cache-Control", "no-store");
        res.status(503).json({ error: "partner_staff_proxy_unavailable" });
        return;
      }
      try {
        const upstream = await options.platformFetch(new Request(
          "https://platform.internal/api/internal/partner-network/staff-actions",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-arftech-partner-staff-assertion": assertion,
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          },
        ));
        const contentType = upstream.headers.get("content-type")?.toLowerCase() ?? "";
        if (!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:\s*;|$)/i.test(contentType)) {
          res.status(502).json({ error: "partner_staff_upstream_invalid_response" });
          return;
        }
        const payload = await readBoundedResponseText(upstream);
        if (payload === null) {
          res.status(502).json({ error: "partner_staff_upstream_response_too_large" });
          return;
        }
        try {
          JSON.parse(payload);
        } catch {
          res.status(502).json({ error: "partner_staff_upstream_invalid_response" });
          return;
        }
        res.status(upstream.status).type("application/json").send(payload);
      } catch {
        res.setHeader("Cache-Control", "no-store");
        res.status(503).json({ error: "partner_staff_proxy_unavailable" });
      }
    },
  );
  return router;
}
