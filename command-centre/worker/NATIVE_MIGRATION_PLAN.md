# Cloudflare-native Command Centre migration

## Current production boundary

The current production Command Centre still runs on Render and uses Neon PostgreSQL as its system of record. The existing Cloudflare Worker is only a bridge to Render. The existing Hyperdrive configuration connects to the production Neon database, but it is not yet used by the live Command Centre API.

Keep Render, Neon, the production bridge, and current DNS routing active until the Cloudflare-native candidate passes the complete acceptance gates below. Do not run production migrations, write production data, change DNS, or remove existing services as part of candidate validation.

## Verified compatibility route

Cloudflare's current Workers documentation supports Express through the Node HTTP server integration:

- Enable `nodejs_compat` and use `cloudflare:node`'s `httpServerHandler`.
- Start the existing Express application on its internal port, then adapt the Node HTTP server to the Worker request handler.
- Load Worker string bindings into the legacy bootstrap environment before dynamically importing the existing server module. The Hyperdrive connection string takes precedence over `DATABASE_URL`.
- The candidate uses the existing Hyperdrive binding for Neon PostgreSQL. It does not create a D1 database or move the production database.
- Render keeps its existing `pg.Pool` behavior. The Worker candidate opts into one `pg.Client` per database operation, while keeping each multi-query transaction on one client until COMMIT/ROLLBACK.
- The Express static filesystem mount is disabled only in the Worker runtime. Cloudflare Assets serves the dashboard, including SPA fallback; HTML responses retain `Cache-Control: no-store`.
- Node signal shutdown hooks are registered only in the Render runtime. Worker lifecycle remains controlled by Cloudflare.

## Implemented candidate

The isolated candidate lives on branch `cloudflare/native-express-runtime-adapter` and is proposed in PR #94.

- `api/src/cloudflare-worker.ts`: Cloudflare Worker entrypoint for the existing Express server.
- `api/src/cloudflare-runtime.d.ts`: type declaration for the Cloudflare Node HTTP integration.
- `api/wrangler.cloudflare-native.toml`: separate Worker configuration with the existing Hyperdrive binding and dashboard Assets.
- `api/src/database/postgres-database.ts`: optional per-operation PostgreSQL client mode; Render's pool remains the default.
- `api/src/app.ts`: static filesystem serving can be disabled in the Worker while remaining enabled by default on Render.
- `api/src/server.ts`: process signal handlers are skipped in the Worker runtime.
- `.github/workflows/command-centre-api.yml`: validates API typecheck, tests, build, and the native Worker Wrangler dry run.

## CI validation

The latest candidate commit has passed the following GitHub Actions workflows:

- Command Centre API checks: browser JavaScript syntax, TypeScript typecheck, API tests, build, and Wrangler dry-run bundle validation.
- Command Centre Worker checks: existing Worker unit tests and Wrangler bundle validation.
- Command Centre database migration tests: migration CLI build, migration application against an ephemeral PostgreSQL database, repeat-run/no-op behavior, rollback/checksum/concurrency checks, repository tests, session/OIDC/invitation tests, and tenant isolation checks.

These checks validate the code and migration suite. They do not prove the full application has run inside a deployed Cloudflare Worker.

## Remaining migration gates

1. **Candidate configuration:** transfer the production runtime settings and secrets into Cloudflare Worker bindings through a secure dashboard/secret workflow. Never put secret values in source control, PR comments, or chat. The Render service currently has keys for `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OIDC_ISSUER`, `OIDC_POST_LOGIN_REDIRECT_URL`, `OIDC_REDIRECT_URI`, `OIDC_TRANSACTION_ENCRYPTION_KEY`, `PGSSL`, and `RESEND_API_KEY`. `DATABASE_URL` is replaced at runtime by the Hyperdrive connection string. Check linked environment groups separately before considering the list complete.
2. **Isolated runtime smoke test:** deploy only the candidate Worker with access restricted. Verify `/healthz`, `/readyz`, dashboard assets, and API 404 behavior. Do not expose a publicly usable admin endpoint backed by production data.
3. **Authentication and authorization:** verify Google OIDC login/callback/logout, cookies, CSRF, staff roles, tenant/division boundaries, invitations, sessions, and audit logging.
4. **Database behavior:** verify read queries, transaction commit/rollback, connection behavior under concurrent requests, readiness, and safe error handling through Hyperdrive. Use read-only or explicitly safe fixtures; do not mutate production records during smoke testing.
5. **Operational parity:** verify every module and external integration, including notifications, email, catalogue, quotations, orders, pricing, finance, HR, partnerships, contracts, approvals, and reports.
6. **Performance and resilience:** test cold starts, concurrent requests, timeouts, rate limiting, database connection usage, and Cloudflare request limits.
7. **Cutover plan:** document DNS/route change, session continuity, monitoring, rollback steps, and a verification checklist. Keep Render and Neon available during the rollback window.

## Explicit non-goals until separately approved

- No production DNS or route change.
- No production schema/data migration or writes for testing.
- No Render suspension, shutdown, or deletion.
- No credential rotation or replacement without a planned secure handover.
- No customer or staff account changes.

## Acceptance criteria

The Cloudflare-native service is not production-ready until it serves the complete Command Centre API and dashboard without forwarding application requests to Render; passes staff authentication, session, authorization, audit, and tenant-isolation tests; demonstrates safe Hyperdrive behavior; and verifies every operational integration. Production cutover requires a separate explicit confirmation after these gates pass.
