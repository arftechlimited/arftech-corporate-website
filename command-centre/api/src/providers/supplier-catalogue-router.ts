import { Router } from "express";
import { requireAnyRole } from "../security/authorization.js";

type Fetcher = typeof fetch;
type SourceStatus = "available" | "unavailable" | "not_configured";
type DiagnosticCode =
  | "available"
  | "authentication_rejected"
  | "rate_limited"
  | "endpoint_not_found"
  | "supplier_error"
  | "invalid_response"
  | "network_error"
  | "not_configured";

type CatalogueSource = {
  key: string;
  label: string;
  path: string;
  category: string;
};

const SOURCES: CatalogueSource[] = [
  { key: "servicePrices", label: "Supplier price reference", path: "/prices", category: "Pricing reference" },
  { key: "dataMTN", label: "MTN direct data bundles", path: "/data/variations?network=mtn-data", category: "Data bundles" },
  { key: "dataAirtel", label: "Airtel direct data bundles", path: "/data/variations?network=airtel-data", category: "Data bundles" },
  { key: "dataGlo", label: "Glo direct data bundles", path: "/data/variations?network=glo-data", category: "Data bundles" },
  { key: "data9mobile", label: "9mobile direct data bundles", path: "/data/variations?network=etisalat-data", category: "Data bundles" },
];

const ALLOWED_CATALOGUE_FIELDS = new Set([
  "name", "plan_name", "plan", "description", "title", "service", "network",
  "code", "variation_code", "bundle", "data_id", "serviceID", "service_id",
  "price", "amount", "variation_amount", "cost", "discount",
  "is_active", "status",
]);

function safeRows(body: unknown): Array<Record<string, string | number | boolean | null>> {
  const rows: Array<Record<string, string | number | boolean | null>> = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    const source = value as Record<string, unknown>;
    const row: Record<string, string | number | boolean | null> = {};
    for (const [key, field] of Object.entries(source)) {
      if (ALLOWED_CATALOGUE_FIELDS.has(key) &&
          (["string", "number", "boolean"].includes(typeof field) || field === null)) {
        row[key] = field as string | number | boolean | null;
      }
    }
    if (Object.keys(row).length) {
      rows.push(row);
      return;
    }
    Object.values(source).forEach(visit);
  };
  if (!body || typeof body !== "object") return rows;
  const root = body as Record<string, unknown>;
  visit(root.data ?? body);
  return rows;
}

function errorCodeForStatus(status: number): DiagnosticCode {
  if (status === 401 || status === 403) return "authentication_rejected";
  if (status === 404) return "endpoint_not_found";
  if (status === 429) return "rate_limited";
  return "supplier_error";
}

export function createSupplierCatalogueRouter(apiKey?: string, fetcher: Fetcher = fetch) {
  const router = Router();
  router.get("/admin/supplier-catalogue", requireAnyRole("super_admin"), async (_req, res) => {
    const checkedAt = new Date().toISOString();
    const results = await Promise.all(SOURCES.map(async (source) => {
      if (!apiKey) {
        return { ...source, status: "not_configured" as SourceStatus, diagnosticCode: "not_configured" as DiagnosticCode, httpStatus: null, items: [] };
      }
      try {
        const response = await fetcher("https://api.arewasmart.com.ng/api/v1" + source.path, {
          method: "GET",
          headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) {
          return {
            ...source,
            status: "unavailable" as SourceStatus,
            diagnosticCode: errorCodeForStatus(response.status),
            httpStatus: response.status,
            items: [],
          };
        }
        let body: unknown;
        try {
          body = await response.json();
        } catch {
          return { ...source, status: "unavailable" as SourceStatus, diagnosticCode: "invalid_response" as DiagnosticCode, httpStatus: response.status, items: [] };
        }
        const rows = safeRows(body);
        const root = body && typeof body === "object" ? body as Record<string, unknown> : {};
        const successful = root.status === "success" || root.status === true || rows.length > 0;
        return {
          ...source,
          status: successful ? "available" as SourceStatus : "unavailable" as SourceStatus,
          diagnosticCode: successful ? "available" as DiagnosticCode : "invalid_response" as DiagnosticCode,
          httpStatus: response.status,
          items: successful ? rows : [],
        };
      } catch {
        return { ...source, status: "unavailable" as SourceStatus, diagnosticCode: "network_error" as DiagnosticCode, httpStatus: null, items: [] };
      }
    }));

    const authRejected = results.some(source => source.diagnosticCode === "authentication_rejected");
    const successfulSource = results.some(source => source.status === "available");
    const keyStatus = !apiKey
      ? "not_configured"
      : authRejected && !successfulSource
        ? "rejected"
        : successfulSource && !authRejected
          ? "accepted"
          : "inconclusive";

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    return res.status(200).json({
      checkedAt,
      supplier: "Arewa Smart",
      mode: "read_only_direct_data_diagnostic",
      credential: { configured: Boolean(apiKey), status: keyStatus },
      networks: ["MTN", "Airtel", "Glo", "9mobile"],
      disclaimer: "Supplier catalogue and wholesale prices are reference information only. This diagnostic does not approve providers, change customer prices, activate services, initiate purchases, or change balances.",
      sources: results,
    });
  });
  return router;
}
