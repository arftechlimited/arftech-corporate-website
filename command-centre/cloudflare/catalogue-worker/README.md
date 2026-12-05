# ARFTECH public catalogue Worker

This is a separate, read-only Worker for the public Unique Store catalogue.

## Scope and safety

- Reads only approved, published, verified products for the active `arftech-limited` organisation.
- Uses the dedicated `arftech_cf_catalogue_ro` Postgres role through Hyperdrive.
- The database role is restricted to the public product projection and organisation lookup columns; it cannot read staff identities, audit events, customer records, or wallet data.
- No write, authentication, wallet, order, Paystack, or digital-service routes are implemented.
- CORS is limited to `https://arftech.com.ng` and `https://www.arftech.com.ng`.
- Worker and preview URLs are disabled until an explicit route/cutover is approved.

## Endpoints

- `GET /healthz`: no database connection.
- `GET /public/catalogue/products`: public approved catalogue.
- `OPTIONS`: CORS preflight; no database connection.

## Configure and deploy

1. Create a Hyperdrive connection against the isolated Command Centre catalogue migration branch.
2. Use role `arftech_cf_catalogue_ro`, database `neondb`, direct branch compute endpoint, SSL, caching disabled, and a low connection limit.
3. Replace the placeholder Hyperdrive ID in `wrangler.toml`.
4. Run `npm install` and `npm test`.
5. Deploy only after reviewing the Worker and verifying its read-only role against the migration branch.
6. Keep `workers_dev`, preview URLs, and custom routes disabled until a separate public-routing approval.

The existing Render Command Centre and official website remain unchanged.
