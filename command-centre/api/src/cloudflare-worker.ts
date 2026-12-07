import { httpServerHandler } from "cloudflare:node";

interface Env {
  HYPERDRIVE: { connectionString: string };
  ASSETS: { fetch(request: Request): Promise<Response> };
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

      for (const [name, value] of Object.entries(env)) {
        if (typeof value === "string") process.env[name] = value;
      }
      process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
      process.env.PORT = String(API_PORT);
      process.env.COMMAND_CENTRE_SERVE_STATIC = "false";
      process.env.PG_CLIENT_PER_OPERATION = "true";
      process.env.CLOUDFLARE_WORKER = "true";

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
