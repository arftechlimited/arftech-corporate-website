# ARFTECH Command Centre — Cloudflare migration

This deployment is a separate Cloudflare Worker and does not replace the live Render service.

## Architecture

- Cloudflare Worker routes application/API requests to the existing Express application through the supported `cloudflare:node` HTTP server adapter.
- Static frontend assets are served from the Worker Assets binding.
- Cloudflare Hyperdrive connects to the existing Neon PostgreSQL database.
- The container-free Worker path is intentional to avoid requiring Cloudflare Containers or a paid upgrade.
- Render remains the production rollback until authentication, database readiness, UI routes, roles, and every operating module have been verified.

## Required Cloudflare binding

Create a Hyperdrive configuration named `arftech-command-centre-production` using the existing production PostgreSQL connection string. Do this in the Cloudflare dashboard's Hyperdrive section; do not paste the connection string into GitHub, an issue, or chat. Add the resulting Hyperdrive ID as the GitHub Actions repository variable `CLOUDFLARE_HYPERDRIVE_ID`. The deployment workflow inserts that non-secret ID into `wrangler.toml` at deploy time. The Cloudflare API token does not need Hyperdrive write permission.

## Worker secrets

The Worker reads the following secrets when present: `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI`, `OIDC_POST_LOGIN_REDIRECT_URL`, `OIDC_TRANSACTION_ENCRYPTION_KEY`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ENQUIRY_NOTIFY_TO`, `AGRICULTURE_ENQUIRY_NOTIFY_TO`, and `SERVICE_PRICING_SYNC_SECRET`.

Use the Cloudflare Worker secrets interface to set these values. The OIDC callback and post-login URLs must be updated to the final Cloudflare hostname and registered with the identity provider before login testing. Never reuse a Render callback URL for a Cloudflare-origin login.

## Safety

- No production DNS route is created by this configuration.
- No database migration is run by deployment.
- Do not move the official hostname until /healthz, /readyz, sign-in/callback, sign-out, session persistence, admin authorization, audit logging, and all module read/write tests pass.
