import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { AuditSink } from "../security/audit.js";
import { requireAnyRole } from "../security/authorization.js";

type SafeCheck = { available: boolean; error_code: string | null };
type ReadinessPayload = {
  provider: "arewa";
  checked_at: string;
  checks: {
    authentication_and_wallet_access: SafeCheck;
    airtime_price_catalogue: SafeCheck;
    data_catalogues: Record<string, SafeCheck>;
  };
  services: { airtime: { available: boolean }; data: { available: boolean } };
  purchase_requests_sent: 0;
  customer_wallets_accessed: false;
};

function isSafeCheck(value: unknown): value is SafeCheck {
  if (!value || typeof value !== "object") return false;
  const check = value as Record<string, unknown>;
  return typeof check.available === "boolean" &&
    (check.error_code === null ||
      (typeof check.error_code === "string" && /^[a-z0-9_]{1,64}$/i.test(check.error_code)));
}

function isReadinessPayload(value: unknown): value is ReadinessPayload {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, any>;
  const catalogues = data.checks?.data_catalogues;
  return data.provider === "arewa" &&
    typeof data.checked_at === "string" &&
    isSafeCheck(data.checks?.authentication_and_wallet_access) &&
    isSafeCheck(data.checks?.airtime_price_catalogue) &&
    !!catalogues && typeof catalogues === "object" &&
    ["mtn-data", "airtel-data", "glo-data", "etisalat-data"].every((network) => isSafeCheck(catalogues[network])) &&
    typeof data.services?.airtime?.available === "boolean" &&
    typeof data.services?.data?.available === "boolean" &&
    data.purchase_requests_sent === 0 &&
    data.customer_wallets_accessed === false;
}

export function createArewaReadinessRouter(options: {
  platformApiBaseUrl?: string;
  serviceSecret?: string;
  auditSink?: AuditSink;
  fetcher?: typeof fetch;
}) {
  const router = Router();

  router.get("/arewa-readiness", requireAnyRole("super_admin"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const baseUrl = options.platformApiBaseUrl?.trim();
    const secret = options.serviceSecret;
    if (!baseUrl || !secret || secret.length < 32 || !options.auditSink || !options.fetcher) {
      return res.status(503).json({ error: "arewa_readiness_not_configured" });
    }

    try {
      const upstreamUrl = new URL("/api/internal/admin/arewa/readiness", baseUrl);
      const upstream = await options.fetcher(upstreamUrl, {
        method: "GET",
        headers: {
          "x-arftech-arewa-readiness-secret": secret,
          Accept: "application/json",
        },
        cache: "no-store",
      });
      const payload: unknown = await upstream.json().catch(() => null);
      if (!isReadinessPayload(payload)) {
        return res.status(502).json({ error: "arewa_readiness_response_invalid" });
      }

      try {
        await options.auditSink({
          id: randomUUID(),
          actorSubject: req.principal?.subject ?? null,
          organisationId: req.principal?.organisationId,
          action: "READ_AREWA_PROVIDER_READINESS",
          resourceType: "provider_readiness",
          outcome: "success",
          requestId: req.auditRequestId ?? randomUUID(),
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent")?.slice(0, 256) ?? null,
          occurredAt: new Date().toISOString(),
          metadata: {
            airtimeAvailable: payload.services.airtime.available,
            dataAvailable: payload.services.data.available,
            purchaseRequestsSent: 0,
          },
        });
      } catch {
        return res.status(503).json({ error: "arewa_readiness_audit_unavailable" });
      }

      return res.status(200).json({
        provider: payload.provider,
        checkedAt: payload.checked_at,
        checks: payload.checks,
        services: payload.services,
        purchaseRequestsSent: 0,
        customerWalletsAccessed: false,
        providerResponded: upstream.ok,
      });
    } catch {
      return res.status(502).json({ error: "arewa_readiness_unavailable" });
    }
  });

  return router;
}
