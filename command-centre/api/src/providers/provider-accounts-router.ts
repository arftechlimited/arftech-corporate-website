import { Router } from "express";
import { requireAnyRole } from "../security/authorization.js";

type ProviderStatus = "available" | "not_configured" | "unavailable";

async function readJson(url: string, token: string, paystack = false): Promise<unknown> {
  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("provider_unavailable");
  const body: unknown = await response.json();
  if (paystack && (!body || typeof body !== "object" || (body as { status?: unknown }).status !== true)) {
    throw new Error("provider_unavailable");
  }
  return body;
}

function finiteAmount(value: unknown): string | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? String(amount) : null;
}

export function createProviderAccountsRouter(paystackSecret?: string, arewaApiKey?: string) {
  const router = Router();
  // Read-only account-specific Arewa slip catalogue. Never expose the provider token,
  // identity numbers, or transaction data; this route is restricted to Super Admin.
  router.get("/admin/provider-accounts/arewa-slips", requireAnyRole("super_admin"), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    if (!arewaApiKey?.trim()) {
      return res.status(503).json({ status: "not_configured", error: "arewa_provider_not_configured" });
    }
    try {
      const body = await readJson("https://api.arewasmart.com.ng/api/v1/slips", arewaApiKey) as {
        data?: unknown;
        slips?: unknown;
      };
      const payload = body && typeof body === "object" && "data" in body ? body.data : body;
      const rows = Array.isArray(payload)
        ? payload
        : payload && typeof payload === "object" && "slips" in payload && Array.isArray(payload.slips)
          ? payload.slips
          : [];
      const allowed = new Set(["S701", "S702", "S703", "S704", "S705", "S706", "S707", "S708"]);
      const slips = rows.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as Record<string, unknown>;
        const code = String(row.field_code || row.code || "");
        if (!allowed.has(code)) return [];
        const rawPrice = row.price;
        const price = rawPrice === null || rawPrice === undefined || rawPrice === ""
          ? null : finiteAmount(rawPrice);
        return [{
          code,
          name: typeof row.name === "string" ? row.name : typeof row.slip_name === "string" ? row.slip_name : "",
          category: typeof row.verification_type === "string" ? row.verification_type : typeof row.category === "string" ? row.category : "",
          supplierCostNaira: price,
          currency: "NGN",
          providerStatus: typeof row.status === "string" ? row.status : row.is_active === false ? "inactive" : "available",
        }];
      });
      return res.status(200).json({
        status: slips.length ? "available" : "empty_or_unrecognised",
        provider: "Arewa Smart",
        source: "/api/v1/slips",
        checkedAt: new Date().toISOString(),
        expectedCodes: [...allowed],
        returnedCount: slips.length,
        slips,
        note: "Live account catalogue only. Values are not saved as ARFTECH supplier costs and do not publish customer prices.",
      });
    } catch {
      return res.status(502).json({ status: "unavailable", error: "arewa_slip_catalogue_unavailable" });
    }
  });

  router.get("/admin/provider-accounts", requireAnyRole("super_admin", "executive", "finance"), async (_req, res) => {
    const checkedAt = new Date().toISOString();
    const [paystackResult, arewaResult] = await Promise.all([
      (async () => {
        if (!paystackSecret) return { status: "not_configured" as ProviderStatus, balances: [] };
        try {
          const body = await readJson("https://api.paystack.co/balance", paystackSecret, true) as {
            data?: Array<{ currency?: unknown; balance?: unknown }>;
          };
          const balances = Array.isArray(body.data) ? body.data.flatMap((row) => {
            const balanceKobo = finiteAmount(row.balance);
            return balanceKobo === null ? [] : [{
              currency: typeof row.currency === "string" ? row.currency : "NGN",
              balanceKobo,
              balance: (Number(balanceKobo) / 100).toFixed(2),
            }];
          }) : [];
          return balances.length ? { status: "available" as ProviderStatus, balances } : { status: "unavailable" as ProviderStatus, balances: [] };
        } catch { return { status: "unavailable" as ProviderStatus, balances: [] }; }
      })(),
      (async () => {
        if (!arewaApiKey) return { status: "not_configured" as ProviderStatus };
        try {
          const body = await readJson("https://api.arewasmart.com.ng/api/v1/wallet/balance", arewaApiKey) as { data?: Record<string, unknown> };
          const data = body && typeof body === "object" && body.data && typeof body.data === "object"
            ? body.data : body as unknown as Record<string, unknown>;
          const balance = finiteAmount(data.balance);
          if (balance === null) return { status: "unavailable" as ProviderStatus };
          return {
            status: "available" as ProviderStatus,
            currency: typeof data.currency === "string" ? data.currency : "NGN",
            balance,
            bonus: finiteAmount(data.bonus),
            referralBonus: finiteAmount(data.ref_bonus),
            heldAmount: finiteAmount(data.hold_amount),
            accountStatus: typeof data.status === "string" ? data.status : "unknown",
          };
        } catch { return { status: "unavailable" as ProviderStatus }; }
      })(),
    ]);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    return res.status(200).json({
      checkedAt,
      disclaimer: "Provider balances are not ARFTECH company cash or customer wallet balances.",
      paystack: paystackResult,
      arewaSmart: arewaResult,
    });
  });
  return router;
}
