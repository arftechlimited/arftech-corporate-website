# ARFTECH public catalogue Worker

This is a separate, read-only Worker for the public Unique Store catalogue.

## Scope and safety

- Reads only approved, published, verified products for the active `arftech-limited` organisation.
- Uses the dedicated `arftech_cf_catalogue_ro` Postgres role through Hyperdrive.
- The database role is restricted to the public product projection and organisation lookup columns; it cannot read staff identities, audit events, customer records, or wallet data.
- The catalogue Worker never writes to Neon. A narrowly scoped `POST /public/catalogue/enquiries` is forwarded through the `ENQUIRY_API` service binding to the Command Centre production Worker, where the existing validated, rate-limited enquiry route persists the record and attempts customer/staff email notifications. No wallet, order, Paystack, or digital-service routes are exposed here.
- CORS is limited to the approved ARFTECH storefront origins.
- The `ENQUIRY_API` service binding targets `arftech-command-centre-native` in production; it does not expose the Command Centre hostname to browser clients.
- Worker and preview URLs are disabled until an explicit route/cutover is approved.

## Endpoints

- `GET /healthz`: no database connection.
- `GET /public/catalogue/products`: public approved catalogue.
- `POST /public/catalogue/enquiries`: forwards only customer enquiry submissions to the Command Centre production API; the catalogue Worker’s read-only database role is not used for writes.
- `OPTIONS`: CORS preflight; no database connection.

## Configure and deploy

1. Create a Hyperdrive connection against the isolated Command Centre catalogue migration branch.
2. Use role `arftech_cf_catalogue_ro`, database `neondb`, direct branch compute endpoint, SSL, caching disabled, and a low connection limit.
3. Replace the placeholder Hyperdrive ID in `wrangler.toml`.
4. Run `npm install` and `npm test`.
5. Deploy only after reviewing the Worker and verifying its read-only role against the migration branch.
6. Keep `workers_dev`, preview URLs, and custom routes disabled until a separate public-routing approval.

The existing Render Command Centre and official website remain unchanged.
