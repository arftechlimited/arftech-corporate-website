import { httpServerHandler } from "cloudflare:node";

interface Env {
  HYPERDRIVE: { connectionString: string };
  ASSETS: { fetch(request: Request): Promise<Response> };
  [key: string]: unknown;
}

const API_PORT = 10000;
const PUBLIC_BASE_PATH = "/command-centre";
let apiHandlerPromise: Promise<(request: Request) => Promise<Response>> | undefined;

async function getApiHandler(env: Env): Promise<(request: Request) => Promise<Response>> {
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
      await import("./server.js");
      return httpServerHandler({ port: API_PORT });
    })();
  }
  return apiHandlerPromise;
}

function withoutPublicBasePath(request: Request): Request {
  const url = new URL(request.url);
  if (url.pathname === PUBLIC_BASE_PATH) {
    url.pathname = "/";
  } else if (url.pathname.startsWith(PUBLIC_BASE_PATH + "/")) {
    url.pathname = url.pathname.slice(PUBLIC_BASE_PATH.length) || "/";
  }
  return new Request(url, request);
}

function withPublicBasePath(response: Response): Response {
  const location = response.headers.get("location");
  if (!location || !location.startsWith("/") || location.startsWith(PUBLIC_BASE_PATH + "/")) return response;
  const headers = new Headers(response.headers);
  headers.set("Location", PUBLIC_BASE_PATH + location);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const incomingPath = new URL(request.url).pathname;
      const isPublicPath = incomingPath === PUBLIC_BASE_PATH || incomingPath.startsWith(PUBLIC_BASE_PATH + "/");
      if (incomingPath.startsWith("/command-centre/") === false && incomingPath !== PUBLIC_BASE_PATH && !incomingPath.startsWith("/api/") && !incomingPath.startsWith("/auth/") && incomingPath !== "/healthz" && incomingPath !== "/readyz") {
        return new Response("Not found", { status: 404 });
      }
      const normalizedRequest = isPublicPath ? withoutPublicBasePath(request) : request;
      const handler = await getApiHandler(env);
      const response = await handler(normalizedRequest);
      const pathname = new URL(normalizedRequest.url).pathname;
      const isApiPath = pathname === "/healthz" || pathname === "/readyz" || pathname.startsWith("/api/") || pathname.startsWith("/auth/");
      if (response.status !== 404 || isApiPath || !["GET", "HEAD"].includes(request.method)) {
        return withPublicBasePath(response);
      }
      const assetRequest = new Request(normalizedRequest, { headers: request.headers });
      const assetResponse = await env.ASSETS.fetch(assetRequest);
      if (assetResponse.headers.get("content-type")?.includes("text/html")) {
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-store");
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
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
