import { httpServerHandler } from "cloudflare:node";

interface Env {
  HYPERDRIVE: { connectionString: string };
  ASSETS: { fetch(request: Request): Promise<Response> };
  [key: string]: unknown;
}

const API_PORT = 10000;
let apiHandlerPromise: Promise<(request: Request) => Promise<Response>> | undefined;

async function getApiHandler(env: Env): Promise<(request: Request) => Promise<Response>> {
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

      // Import only after Worker bindings have been copied into the legacy
      // bootstrap's environment. server.ts creates the Express HTTP server.
      await import("./server.js");
      return httpServerHandler({ port: API_PORT });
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
    } catch {
      return Response.json(
        { status: "unavailable", service: "arftech-command-centre" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  },
};
