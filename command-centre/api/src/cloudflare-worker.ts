import { httpServerHandler } from "cloudflare:node";
import { isCustomerPlatformRequest } from "./customer-platform-routing.js";
import { setCustomerAddressPlatformFetch, setPublicEnquiryFetch, setOidcProviderFetch, getOidcProviderFetch } from "./runtime-bindings.js";

interface Env {
  HYPERDRIVE: { connectionString: string };
  ASSETS: { fetch(request: Request): Promise<Response> };
  PLATFORM_API?: { fetch(request: Request): Promise<Response> };
  RUNTIME_DIAGNOSTICS?: string;
  RUNTIME_TEST_MODE?: string;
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

      setCustomerAddressPlatformFetch(env.PLATFORM_API
        ? (input, init) => env.PLATFORM_API!.fetch(new Request(input, init))
        : undefined);

      // Capture the Worker's native fetch before importing Node-side services.
      // Resend enquiry delivery must not depend on fetch resolution inside the
      // cloudflare:node HTTP-server adapter.
      setPublicEnquiryFetch((input, init) => fetch(input, init));
      // OIDC discovery and code exchange must use the Worker's native outbound fetch,
      // not a fetch implementation resolved inside the Node HTTP-server adapter.
      setOidcProviderFetch((input, init) => fetch(input, init));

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
      // Test-only probe. RUNTIME_TEST_MODE is set exclusively in the isolated
      // runtime-test Worker config, never on production or candidate Workers.
      if (
        env.RUNTIME_TEST_MODE === "true" &&
        request.method === "GET" &&
        new URL(request.url).pathname === "/__runtime/oidc-fetch"
      ) {
        await getApiHandler(env);
        const oidcFetch = getOidcProviderFetch();
        if (typeof oidcFetch !== "function") {
          return Response.json({ status: "unavailable", code: "oidc_fetch_unbound" }, {
            status: 503,
            headers: { "Cache-Control": "no-store" },
          });
        }
        try {
          const discoveryResponse = await oidcFetch(
            "https://accounts.google.com/.well-known/openid-configuration",
            { headers: { Accept: "application/json" } },
          );
          if (!discoveryResponse.ok) {
            return Response.json({
              status: "unavailable",
              code: "oidc_discovery_http_error",
              upstreamStatus: discoveryResponse.status,
            }, { status: 502, headers: { "Cache-Control": "no-store" } });
          }
          const metadata = await discoveryResponse.json() as { issuer?: unknown };
          const issuerMatches = metadata.issuer === "https://accounts.google.com";
          return Response.json({
            status: issuerMatches ? "ok" : "unavailable",
            oidcProviderFetchBound: true,
            discoveryHttpStatus: discoveryResponse.status,
            issuerMatches,
          }, {
            status: issuerMatches ? 200 : 502,
            headers: { "Cache-Control": "no-store" },
          });
        } catch {
          return Response.json({ status: "unavailable", code: "oidc_discovery_fetch_failed" }, {
            status: 502,
            headers: { "Cache-Control": "no-store" },
          });
        }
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
      const body = env.RUNTIME_DIAGNOSTICS === "true"
        ? { status: "unavailable", service: "arftech-command-centre", diagnostic: details }
        : { status: "unavailable", service: "arftech-command-centre" };
      return Response.json(body, {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
