import { httpServerHandler } from "cloudflare:node";

interface Env {
  HYPERDRIVE: { connectionString: string };
  ASSETS: { fetch(request: Request): Promise<Response> };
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

      // The existing server bootstrap reads its configuration from process.env.
      // Copy only string-valued Worker bindings; never stringify resource objects.
      for (const [name, value] of Object.entries(env)) {
        if (typeof value === "string") process.env[name] = value;
      }
      process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
      process.env.PORT = String(API_PORT);
      process.env.COMMAND_CENTRE_SERVE_STATIC = "false";
      process.env.PG_CLIENT_PER_OPERATION = "true";
      process.env.CLOUDFLARE_WORKER = "true";

      // Import after Worker bindings are available. server.ts exports the exact
      // Node HTTP server instance created by Express. Passing that instance avoids
      // a second port lookup and uses Cloudflare's direct-server adapter path.
      const { server } = await import("./server.js");
      const handler = httpServerHandler(server);
      if (typeof handler !== "function") {
        throw new TypeError("cloudflare_http_server_handler_not_callable");
      }
      return handler;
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
      // The Express app deliberately skips filesystem static serving in Workers.
      // Cloudflare Assets owns the dashboard files and immutable static assets.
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
      return Response.json(
        { status: "unavailable", service: "arftech-command-centre" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  },
};
