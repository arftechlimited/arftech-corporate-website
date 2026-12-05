# Cloudflare-native Command Centre migration

## Current production boundary

The Cloudflare Worker is currently a bridge to the Render API. Render remains the active application runtime and Neon remains the production PostgreSQL system of record. The existing Hyperdrive configuration targets that Neon database, but the bridge Worker has no Hyperdrive binding and does not query PostgreSQL.

Do not change production DNS, the active Worker route, Render service state, Neon data, or credentials as part of this foundation work.

## Compatibility findings

- The API is currently bootstrapped as a long-running Express/Node.js process in `api/src/server.ts`.
- Its database adapter uses `pg` `Pool`, `PoolClient`, explicit `BEGIN/COMMIT/ROLLBACK`, and `pool.end()`.
- The app depends on process environment, Node process lifecycle and signals, Express middleware/router behavior, and some Node filesystem/path functionality.
- Cloudflare documents node-postgres (`pg`) as the recommended PostgreSQL driver for Workers with Hyperdrive. The Worker must enable `nodejs_compat` and provide a Hyperdrive binding. The existing Hyperdrive config is therefore a viable connection target, subject to an isolated runtime test.
- The existing `PostgresDatabase` cannot be assumed to work unchanged in Workers: its pool lifecycle, idle-client event handling, process.stderr logging, and shutdown semantics need explicit review. Transaction semantics must remain intact.

## Required implementation sequence

1. **Isolated Worker database proof:** create a non-production Worker entrypoint/test harness that receives a Hyperdrive binding, constructs a bounded `pg` client/pool using `env.HYPERDRIVE.connectionString`, runs read-only `SELECT 1`, and proves a transaction can BEGIN/ROLLBACK. Do not use production user data or perform writes.
2. **Runtime adapter:** introduce a Fetch-native application entrypoint and request-scoped environment/configuration. Do not start an Express listener or depend on process signals in the Worker runtime.
3. **Route and middleware compatibility:** port or adapt authentication, OIDC callbacks, cookie/session handling, CORS, rate limiting, body limits, security headers, and all existing route modules. Preserve fail-closed authorization.
4. **Database adapter:** preserve parameterized queries and transaction boundaries. Review every pool/client lifecycle assumption for Workers and Hyperdrive transaction pooling.
5. **External integrations:** adapt email, invitation, notification, and any background/scheduled work to supported Worker APIs without exposing secrets.
6. **Regression and parity:** exercise every Command Centre module, staff login/logout, role/tenant/division authorization, audit logging, invitation flows, readiness checks, and error handling against a safe isolated database copy or read-only fixtures.
7. **Controlled cutover:** only after all checks pass, prepare a rollback plan and then separately authorize/perform production route cutover. Keep Render and Neon available until the Cloudflare-native service has passed live verification.

## Explicit non-goals for this foundation change

- No production Hyperdrive binding added to the bridge Worker.
- No production database migration or schema/data mutation.
- No production DNS/route change.
- No Render shutdown or deletion.
- No secrets copied into source control.
- No customer/staff account changes.

## Acceptance criteria

- Worker-native API serves the complete existing API surface without forwarding requests to Render.
- Database reads and transaction rollback are verified through Hyperdrive.
- Existing staff authentication, permissions, sessions, and audit behavior pass regression tests.
- All operational integrations are verified.
- Production readiness and rollback are documented before any traffic switch.
