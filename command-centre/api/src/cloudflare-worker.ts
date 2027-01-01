import { httpServerHandler } from "cloudflare:node";
import { isCustomerPlatformRequest } from "./customer-platform-routing.js";
import { createCommandCentreUnavailableResponse, setCustomerAddressPlatformFetch, setPartnerNetworkPlatformFetch, setPublicEnquiryFetch, setIdFinderGrantCapabilityDispatch, setIdFinderGrantInspection } from "./runtime-bindings.js";

interface Env {
  HYPERDRIVE: { connectionString: string };
  ASSETS: { fetch(request: Request): Promise<Response> };
  PROMOTIONAL_MEDIA?: { put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: { httpMetadata?: { contentType?: string; cacheControl?: string }; customMetadata?: Record<string,string> }): Promise<unknown> };
  PROMOTIONAL_MEDIA_PUBLIC_BASE_URL?: string;
  PLATFORM_API?: { fetch(request: Request): Promise<Response> };
  PARTNER_NETWORK_STAFF_API?: { fetch(request: Request): Promise<Response> };
  IDFINDER_STAFF_API?: { fetch(request: Request): Promise<Response> };
  IDFINDER_STAFF_INTERNAL_SERVICE_SECRET?: string;
  RUNTIME_DIAGNOSTICS?: string;
  [key: string]: unknown;
}

const API_PORT = 10000;
type ApiRequestHandler = (request: Request) => Promise<Response>;

function safeErrorDetails(error: unknown): { name: string; message: string } {
  const name = error instanceof Error ? error.name : "UnknownError";
  let message = error instanceof Error ? error.message : String(error);
  message = message
    .replace(new RegExp("postgres(?:ql)?:\\/\\/[^\\s]+", "gi"), "[redacted-connection-string]")
    .replace(new RegExp("(password|passwd|secret|token|authorization|api[_-]?key)\\s*[:=]\\s*[^\\s,;]+", "gi"), "$1=[redacted]")
    .replace(new RegExp("https?:\\/\\/[^\\s]+", "gi"), "[redacted-url]")
    .slice(0, 500);
  return { name: name.slice(0, 80), message };
}

let apiHandlerPromise: Promise<ApiRequestHandler> | undefined;

async function getApiHandler(env: Env): Promise<ApiRequestHandler> {
  if (!apiHandlerPromise) {
    apiHandlerPromise = (async () => {
      if (!env.HYPERDRIVE?.connectionString) {
        throw new Error("hyperdrive_binding_missing");
      }

      // Cloudflare secret bindings are not guaranteed to be enumerable on the
      // env object. Read required bindings by name so secrets reach Node's
      // process.env before the API module is imported and captures its config.
      const runtimeEnvironmentKeys = [
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "OIDC_CLIENT_ID",
        "OIDC_CLIENT_SECRET",
        "OIDC_ISSUER",
        "OIDC_AUDIENCE",
        "OIDC_JWKS_URL",
        "OIDC_REDIRECT_URI",
        "OIDC_POST_LOGIN_REDIRECT_URL",
        "OIDC_TRANSACTION_ENCRYPTION_KEY",
        "PARTNER_STAFF_ASSERTION_PRIVATE_KEY",
        "RUNTIME_DIAGNOSTICS",
        "EMAIL_FROM",
        "RESEND_API_KEY",
        "ENQUIRY_NOTIFY_TO",
        "AGRICULTURE_ENQUIRY_NOTIFY_TO",
        "INTERNAL_STOCK_SERVICE_SECRET",
        "CUSTOMER_ADDRESSES_ADMIN_SECRET",
        "PAYSTACK_PUBLIC_KEY",
        "PAYSTACK_SECRET_KEY",
        "AREWA_API_KEY",
        "PAYSTACK_WEBHOOK_SECRET",
        "STORE_OPERATIONS_SECRET",
        "SERVICE_PRICING_SYNC_SECRET",
        "AREWA_READINESS_ADMIN_SECRET",
        "PROMOTIONAL_MEDIA_PUBLIC_BASE_URL",
        "PROMOTIONAL_CAMPAIGNS_ADMIN_SECRET",
        "ARFTECH_PLATFORM_API_BASE_URL",
        "IDFINDER_GRANT_CAPABILITY_HMAC_KEY",
      ] as const;
      for (const name of runtimeEnvironmentKeys) {
        const value = env[name];
        if (typeof value === "string") process.env[name] = value;
      }
      process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
      process.env.PORT = String(API_PORT);
      process.env.COMMAND_CENTRE_SERVE_STATIC = "false";
      process.env.PG_CLIENT_PER_OPERATION = "true";
      process.env.CLOUDFLARE_WORKER = "true";

      const runtimeBindings = await import("./runtime-bindings.js");
      runtimeBindings.setPromotionalMediaBucket(env.PROMOTIONAL_MEDIA);

      const platformServiceFetch = env.PLATFORM_API
        ? (input: RequestInfo | URL, init?: RequestInit) => env.PLATFORM_API!.fetch(new Request(input, init))
        : undefined;
      setCustomerAddressPlatformFetch(platformServiceFetch);
      // Partner Network staff actions must never fall back to the general customer Platform API binding.
      const partnerStaffServiceFetch = env.PARTNER_NETWORK_STAFF_API
        ? (input: RequestInfo | URL, init?: RequestInit) => env.PARTNER_NETWORK_STAFF_API!.fetch(new Request(input, init))
        : undefined;
      setPartnerNetworkPlatformFetch(partnerStaffServiceFetch);

      const idFinderStaffSecret = env.IDFINDER_STAFF_INTERNAL_SERVICE_SECRET;
      const idFinderStaffDispatch = env.IDFINDER_STAFF_API &&
        typeof idFinderStaffSecret === "string" && idFinderStaffSecret.length >= 32
        ? async (action: "create" | "revoke", capability: unknown) => {
            const response = await env.IDFINDER_STAFF_API!.fetch(new Request(
              "https://idfinder-staff.internal/api/internal/idfinder/staff/grants",
              {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-arftech-idfinder-service-secret": idFinderStaffSecret,
                },
                body: JSON.stringify({ action, capability }),
              },
            ));
            return response;
          }
        : undefined;
      setIdFinderGrantCapabilityDispatch(idFinderStaffDispatch);
      const idFinderGrantInspection = env.IDFINDER_STAFF_API &&
        typeof idFinderStaffSecret === "string" && idFinderStaffSecret.length >= 32
        ? async (grantId: string, organisationId: string) => {
            const response = await env.IDFINDER_STAFF_API!.fetch(new Request(
              "https://idfinder-staff.internal/api/internal/idfinder/staff/grants",
              {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-arftech-idfinder-service-secret": idFinderStaffSecret,
                },
                body: JSON.stringify({ action: "inspect", grantId, organisationId }),
              },
            ));
            if (!response.ok) throw new Error("idfinder_grant_inspection_unavailable");
            const payload = await response.json() as { grant?: Record<string, unknown>; grantSha256?: string };
            if (!payload.grant || typeof payload.grantSha256 !== "string") {
              throw new Error("idfinder_grant_inspection_invalid_response");
            }
            return { grant: payload.grant, grantSha256: payload.grantSha256 };
          }
        : undefined;
      setIdFinderGrantInspection(idFinderGrantInspection);

      // Capture the Worker's native fetch before importing Node-side services.
      // Resend enquiry delivery must not depend on fetch resolution inside the
      // cloudflare:node HTTP-server adapter.
      setPublicEnquiryFetch((input, init) => fetch(input, init));

      // Bootstrap Express once, then normalize Cloudflare's documented adapter
      // result. Runtime versions may expose it as a fetch function or handler object.
      await import("./server.js");
      const adapter = httpServerHandler({ port: API_PORT });
      if (typeof adapter === "function") {
        return adapter;
      }
      if (
        adapter !== null &&
        typeof adapter === "object" &&
        "fetch" in adapter &&
        typeof adapter.fetch === "function"
      ) {
        return (request: Request) => adapter.fetch(request);
      }
      const shape = adapter === null ? "null" : typeof adapter;
      throw new TypeError("cloudflare_http_server_handler_invalid_shape:" + shape);
    })();
  }
  return apiHandlerPromise;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      // Forward only customer-platform endpoints. Existing Command Centre staff,
      // catalogue, fulfilment, and internal stock routes remain on this Worker.
      if (isCustomerPlatformRequest(request)) {
        if (!env.PLATFORM_API) {
          return Response.json({ status: "unavailable", service: "arftech-platform-api" }, {
            status: 503,
            headers: { "Cache-Control": "no-store" },
          });
        }
        return await env.PLATFORM_API.fetch(request);
      }
      const handler = await getApiHandler(env);
      const response = await handler(request);
      const pathname = new URL(request.url).pathname;
      const isApiPath = pathname === "/healthz" || pathname === "/readyz" || pathname.startsWith("/api/") || pathname.startsWith("/auth/");
      if (response.status !== 404 || isApiPath || !["GET", "HEAD"].includes(request.method)) {
        return response;
      }
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.headers.get("content-type")?.includes("text/html")) {
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-store");
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers,
        });
      }
      return assetResponse;
    } catch (error) {
      const pathname = new URL(request.url).pathname;
      const details = safeErrorDetails(error);
      console.error("command_centre_worker_request_failed", {
        method: request.method,
        pathname,
        errorName: details.name,
        errorMessage: details.message,
      });
      // Keep diagnostic details exclusively in server-side logs. Never expose
      // internal error names or messages in caller-facing responses, even in
      // isolated diagnostic or preview environments.
      return createCommandCentreUnavailableResponse();
    }
  },
  async scheduled(_controller: { cron?: string }, env: Env): Promise<void> {
    try {
      await getApiHandler(env);
      const serverModule = await import("./server.js");
      await serverModule.dispatchPromotionalCampaignOutbox();
      await serverModule.dispatchCustomerProductNotificationOutbox();
      const campaignSecret = env.PROMOTIONAL_CAMPAIGNS_ADMIN_SECRET;
      if (env.PLATFORM_API && typeof campaignSecret === "string" && campaignSecret.length >= 32) {
        const pushResponse = await env.PLATFORM_API.fetch(new Request(
          "https://api.arftech.com.ng/api/internal/admin/customer-push-dispatch",
          {
            method: "POST",
            headers: { "x-arftech-promotion-campaign-secret": campaignSecret },
          },
        ));
        if (!pushResponse.ok) {
          console.error("customer_push_scheduled_dispatch_http_error", { status: pushResponse.status });
        }
      }
    } catch (error) {
      const details = safeErrorDetails(error);
      console.error("promotional_campaign_outbox_scheduled_dispatch_failed", { errorName: details.name, errorMessage: details.message });
    }
  }
};
