import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { AuditSink } from "../security/audit.js";
import { requireAnyRole } from "../security/authorization.js";

interface CustomerAddressRecord {
  id: string;
  sourceType: "guest" | "registered";
  recipientName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  lga: string;
  postcode: string;
  deliveryNote: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
}

interface CustomerAddressResponse {
  records: CustomerAddressRecord[];
  nextCursor: string | null;
  checkedAt: string;
}

function isAddressResponse(value: unknown): value is CustomerAddressResponse {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return Array.isArray(data.records) &&
    data.records.length <= 100 &&
    (data.nextCursor === null || typeof data.nextCursor === "string") &&
    typeof data.checkedAt === "string" &&
    data.records.every((item) => {
      if (!item || typeof item !== "object") return false;
      const row = item as Record<string, unknown>;
      return typeof row.id === "string" &&
        (row.sourceType === "guest" || row.sourceType === "registered") &&
        ["recipientName", "email", "phone", "street", "city", "state", "lga", "postcode", "deliveryNote", "createdAt", "updatedAt"]
          .every((key) => typeof row[key] === "string");
    });
}

export function createCustomerShippingAddressesRouter(options: {
  platformApiBaseUrl?: string;
  serviceSecret?: string;
  auditSink?: AuditSink;
  fetcher?: typeof fetch;
}) {
  const router = Router();

  router.get("/", requireAnyRole("super_admin"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const baseUrl = options.platformApiBaseUrl?.trim();
    const secret = options.serviceSecret;
    if (!baseUrl || !secret || secret.length < 32 || !options.auditSink || !options.fetcher) {
      res.status(503).json({ error: "customer_shipping_addresses_not_configured" });
      return;
    }

    const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
    const rawLimit = typeof req.query.limit === "string" ? req.query.limit : "50";
    const limit = Number(rawLimit);
    if (rawQuery.length > 100 || cursor.length > 128 ||
        !Number.isInteger(limit) || limit < 1 || limit > 100) {
      res.status(400).json({ error: "invalid_customer_address_query" });
      return;
    }

    try {
      const upstreamUrl = new URL("/api/internal/admin/customer-shipping-addresses", baseUrl);
      upstreamUrl.searchParams.set("limit", String(limit));
      if (rawQuery) upstreamUrl.searchParams.set("q", rawQuery);
      if (cursor) upstreamUrl.searchParams.set("cursor", cursor);

      const upstream = await options.fetcher(upstreamUrl, {
        method: "GET",
        headers: { "x-arftech-customer-addresses-secret": secret, Accept: "application/json" },
        cache: "no-store",
      });
      if (!upstream.ok) {
        res.status(502).json({ error: "customer_shipping_addresses_unavailable" });
        return;
      }
      const payload: unknown = await upstream.json();
      if (!isAddressResponse(payload)) {
        res.status(502).json({ error: "customer_shipping_addresses_unavailable" });
        return;
      }

      if (options.auditSink) {
        try {
          await options.auditSink({
            id: randomUUID(),
            actorSubject: req.principal?.subject ?? null,
            organisationId: req.principal?.organisationId,
            action: "READ_CUSTOMER_SHIPPING_ADDRESSES",
            resourceType: "customer_shipping_addresses",
            outcome: "success",
            requestId: req.auditRequestId ?? randomUUID(),
            ipAddress: req.ip ?? null,
            userAgent: req.get("user-agent")?.slice(0, 256) ?? null,
            occurredAt: new Date().toISOString(),
            metadata: { resultCount: payload.records.length },
          });
        } catch {
          // A failed audit write must not leak address data or break the response.
          res.status(503).json({ error: "customer_shipping_addresses_unavailable" });
          return;
        }
      }

      res.status(200).json(payload);
    } catch {
      res.status(502).json({ error: "customer_shipping_addresses_unavailable" });
    }
  });

  return router;
}
