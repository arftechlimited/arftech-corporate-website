import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";

const bindings = env as unknown as Record<string, string | { connectionString: string } | undefined>;
const hyperdrive = bindings.HYPERDRIVE as { connectionString: string };
if (!hyperdrive?.connectionString) throw new Error("Cloudflare Hyperdrive binding is required");

process.env.CLOUDFLARE_WORKERS = "true";
process.env.PORT = "10000";
process.env.DATABASE_URL = hyperdrive.connectionString;

const forwardedSecrets = [
  "OIDC_ISSUER",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "OIDC_REDIRECT_URI",
  "OIDC_POST_LOGIN_REDIRECT_URL",
  "OIDC_TRANSACTION_ENCRYPTION_KEY",
  "OIDC_AUDIENCE",
  "OIDC_JWKS_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "ENQUIRY_NOTIFY_TO",
  "AGRICULTURE_ENQUIRY_NOTIFY_TO",
  "SERVICE_PRICING_SYNC_SECRET"
];
for (const key of forwardedSecrets) {
  const value = bindings[key];
  if (typeof value === "string" && value.length > 0) process.env[key] = value;
}

await import("../../api/src/server.ts");
const api = httpServerHandler({ port: 10000 });

export default {
  fetch(request: Request, workerEnv: { ASSETS: { fetch(request: Request): Promise<Response> } }) {
    const path = new URL(request.url).pathname;
    const backendPaths = ["/api", "/auth", "/healthz", "/readyz", "/public"];
    if (backendPaths.some((prefix) => path === prefix || path.startsWith(prefix + "/"))) {
      return api.fetch(request);
    }
    return workerEnv.ASSETS.fetch(request);
  }
};
