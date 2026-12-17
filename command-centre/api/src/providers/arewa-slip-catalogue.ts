export type ArewaSlipProviderStatus = "available" | "unavailable" | "unknown";
export type ArewaSlipCatalogueStatus = "available" | "empty" | "unrecognised";

const EXPECTED_CODES = ["S701", "S702", "S703", "S704", "S705", "S706", "S707", "S708"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function positiveAmount(value: unknown): string | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount > 0 ? amount.toFixed(2) : null;
}

function providerStatus(row: Record<string, unknown>): ArewaSlipProviderStatus {
  const value = typeof row.status === "string" ? row.status.trim().toLowerCase() : "";
  if (["active", "available", "enabled"].includes(value) || row.is_active === true) return "available";
  if (["inactive", "disabled", "unavailable", "failed"].includes(value) || row.is_active === false) return "unavailable";
  return "unknown";
}

export function normalizeArewaSlipCatalogue(input: unknown) {
  const topLevelKeys = isRecord(input) ? Object.keys(input).sort().slice(0, 30) : [];
  const wrapperStatus = isRecord(input) ? input.status : undefined;
  const nestedData = isRecord(input) ? input.data : undefined;
  const nestedStatus = isRecord(nestedData) ? nestedData.status : undefined;
  const isFailureStatus = (value: unknown) =>
    value === false || (typeof value === "string" && ["error", "failed", "failure"].includes(value.trim().toLowerCase()));
  if (isFailureStatus(wrapperStatus) || isFailureStatus(nestedStatus)) {
    return {
      status: "unrecognised" as ArewaSlipCatalogueStatus,
      provider: "Arewa Smart",
      source: "/api/v1/slips",
      expectedCodes: [...EXPECTED_CODES],
      returnedCount: 0,
      slips: [],
      diagnostics: { responseShape: "supplier_error", topLevelKeys, rawRowCount: null, acceptedRows: 0, rejectedRows: null },
      note: "Supplier explicitly reported an unsuccessful response. No supplier costs are available for approval.",
    };
  }
  let payload: unknown = input;
  if (isRecord(input) && "data" in input) payload = input.data;

  let rows: unknown[] | null = null;
  let responseShape = "unrecognised";
  if (Array.isArray(payload)) {
    rows = payload;
    responseShape = "array";
  } else if (isRecord(payload) && Array.isArray(payload.slips)) {
    rows = payload.slips;
    responseShape = "object.slips";
  } else if (isRecord(input) && Array.isArray(input.slips)) {
    rows = input.slips;
    responseShape = "root.slips";
  }

  if (!rows) {
    return {
      status: "unrecognised" as ArewaSlipCatalogueStatus,
      provider: "Arewa Smart",
      source: "/api/v1/slips",
      expectedCodes: [...EXPECTED_CODES],
      returnedCount: 0,
      slips: [],
      diagnostics: { responseShape, topLevelKeys, rawRowCount: null, acceptedRows: 0, rejectedRows: null },
      note: "Supplier response shape is not recognised. No supplier costs are available for approval.",
    };
  }

  const allowed = new Set<string>(EXPECTED_CODES);
  const slips = rows.flatMap((item) => {
    if (!isRecord(item)) return [];
    const codeValue = item.field_code ?? item.code;
    const code = typeof codeValue === "string" ? codeValue.trim().toUpperCase() : "";
    if (!allowed.has(code)) return [];
    const rawPrice = item.price ?? item.amount ?? item.cost;
    const parsedPrice = positiveAmount(rawPrice);
    const rawCurrency = item.currency ?? item.currency_code;
    const currency = typeof rawCurrency === "string" ? rawCurrency.trim().toUpperCase() : null;
    const status = providerStatus(item);
    const supplierCostNaira = parsedPrice !== null && currency === "NGN" && status === "available" ? parsedPrice : null;
    return [{
      code,
      name: typeof item.name === "string" ? item.name : typeof item.slip_name === "string" ? item.slip_name : "",
      category: typeof item.verification_type === "string" ? item.verification_type : typeof item.category === "string" ? item.category : "",
      supplierCostNaira,
      currency,
      providerStatus: status,
    }];
  });

  const rejectedRows = rows.length - slips.length;
  const status: ArewaSlipCatalogueStatus = rows.length === 0 ? "empty" : slips.length > 0 ? "available" : "unrecognised";
  return {
    status,
    provider: "Arewa Smart",
    source: "/api/v1/slips",
    expectedCodes: [...EXPECTED_CODES],
    returnedCount: slips.length,
    slips,
    diagnostics: { responseShape, topLevelKeys, rawRowCount: rows.length, acceptedRows: slips.length, rejectedRows },
    note: "Live account catalogue only. Supplier cost is usable only when price, NGN currency and active status are explicit. Values are not saved as ARFTECH supplier costs and do not publish customer prices.",
  };
}
