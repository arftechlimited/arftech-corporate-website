import { Router, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";

const BASE_URL = "https://smeapi.com.ng/api/";

export function createSmeapiCatalogueRouter(
  apiKey?: string,
  fetcher: typeof fetch = fetch,
): RequestHandler {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 60_000, limit: 30, standardHeaders: "draft-8",
    legacyHeaders: false, message: { error: "service_catalogue_rate_limited" },
  });

  async function checkProvider(path: "catalog/" | "dataplans/") {
    if (!apiKey) throw new Error("provider_not_configured");
    const response = await fetcher(new URL(path, BASE_URL), {
      method: "GET",
      headers: {
        Authorization: `Token ${apiKey}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("provider_unavailable");
    const body: unknown = await response.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("provider_invalid_response");
    }
  }

  function registerCheck(path: "catalog/" | "dataplans/", route: string) {
    router.get(route, limiter, async (_req, res) => {
      try {
        await checkProvider(path);
        // Do not expose raw supplier payloads or account-tier pricing publicly.
        // A reviewed public-field mapper will be added after real schemas are validated.
        res.setHeader("Cache-Control", "public, max-age=120, stale-while-revalidate=300");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.status(200).json({ source: "smeapi", available: true, fetchedAt: new Date().toISOString() });
      } catch (error) {
        const notConfigured = error instanceof Error && error.message === "provider_not_configured";
        res.setHeader("Cache-Control", "no-store");
        res.status(notConfigured ? 503 : 502).json({
          error: notConfigured ? "service_catalogue_not_configured" : "service_catalogue_temporarily_unavailable",
        });
      }
    });
  }

  registerCheck("catalog/", "/services/catalogue");
  registerCheck("dataplans/", "/services/data-plans");
  return router;
}
