import { Router } from "express";
import { requireAnyRole } from "../security/authorization.js";

type Fetcher = typeof fetch;
type SourceStatus = "available" | "unavailable" | "not_configured";
type CatalogueSource = {
  key: string;
  label: string;
  path: string;
  category: string;
};

const SOURCES: CatalogueSource[] = [
  { key: "servicePrices", label: "Identity and verification prices", path: "/prices", category: "Identity & verification" },
  { key: "dataPlans", label: "All direct data bundles", path: "/data/variations", category: "Data bundles" },
  ...["MTN", "AIRTEL", "GLO", "9MOBILE"].map((network) => ({
    key: "smeData" + network, label: network + " SME and corporate data", path: "/sme-data/variations?network=" + network, category: "SME data",
  })),
  { key: "electricityDiscos", label: "Electricity distribution companies", path: "/electricity/variations", category: "Electricity" },
  ...["dstv", "gotv", "startimes", "showmax"].map((provider) => ({
    key: "tv" + provider, label: provider.toUpperCase() + " bouquets", path: "/tv/variations?service_id=" + provider, category: "Cable TV",
  })),
];

const ALLOWED_CATALOGUE_FIELDS = new Set([
  "name", "plan_name", "plan", "description", "title", "service",
  "code", "variation_code", "bundle", "data_id", "serviceID", "service_id",
  "price", "amount", "variation_amount", "cost",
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

export function createSupplierCatalogueRouter(apiKey?: string, fetcher: Fetcher = fetch) {
  const router = Router();
  router.get("/admin/supplier-catalogue", requireAnyRole("super_admin"), async (_req, res) => {
    const checkedAt = new Date().toISOString();
    const results = await Promise.all(SOURCES.map(async (source) => {
      if (!apiKey) return { ...source, status: "not_configured" as SourceStatus, items: [] };
      try {
        const response = await fetcher("https://api.arewasmart.com.ng/api/v1" + source.path, {
          method: "GET",
          headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) return { ...source, status: "unavailable" as SourceStatus, items: [] };
        const body: unknown = await response.json();
        const rows = safeRows(body);
        const root = body && typeof body === "object" ? body as Record<string, unknown> : {};
        const successful = root.status === "success" || root.status === true || rows.length > 0;
        return { ...source, status: successful ? "available" as SourceStatus : "unavailable" as SourceStatus, items: successful ? rows : [] };
      } catch {
        return { ...source, status: "unavailable" as SourceStatus, items: [] };
      }
    }));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    return res.status(200).json({
      checkedAt,
      supplier: "Arewa Smart",
      mode: "read_only_catalogue",
      disclaimer: "Supplier catalogue data is reference information only. It does not set customer prices, approve services, initiate purchases, or change balances.",
      sources: results,
    });
  });
  return router;
}
