# ARFTECH Platform API

Node.js 20+ / Express API foundation for ARFTECH's corporate enquiry and internal operations workflow.

## Local development

1. Copy `.env.example` to `.env`.
2. Run `npm install`.
3. Run `npm run dev`.

Health: `GET /api/v1/health`. Public enquiry intake: `POST /api/v1/enquiries`.

## Internal administration API

- `GET /api/v1/admin/enquiries?status=new&limit=25&offset=0` — staff enquiry inbox.
- `PATCH /api/v1/admin/enquiries/:id/status` — staff/admin status update; body: `{"status":"in_progress"}`.
- `GET /api/v1/admin/projects?status=reviewing&limit=25&offset=0` — protected project pipeline.
- `GET /api/v1/admin/projects/:id/activity` — latest 100 project activity events.
- `PATCH /api/v1/admin/projects/:id/status` — staff/admin status update; body: `{"status":"in_delivery","note":"Delivery kickoff approved."}`.

Admin endpoints require a valid OIDC bearer token and an active identity pre-registered in `staff_users`. Roles are `admin`, `staff`, and `viewer`; viewers can read but cannot change enquiry status. JWT signatures are verified using the configured JWKS endpoint, including issuer and audience. Staff access is denied by default when the identity is not in the registry. No local passwords are stored.

Configure `STAFF_OIDC_ISSUER`, `STAFF_OIDC_AUDIENCE`, and `STAFF_OIDC_JWKS_URL` only after ARFTECH selects and configures an identity provider. Keep all settings in hosting secrets, not Git.

- `GET /api/v1/admin/overview` — protected enquiry and project summary metrics.

## Internal dashboard

The isolated dashboard shell is at `/admin/` and is not linked from the public company navigation. It includes overview metrics, enquiry management, project pipeline and project activity views.

Before enabling staff access:
1. Deploy the API over HTTPS and set `admin/config.js` `apiBaseUrl` to its API origin.
2. Select and configure an approved OIDC identity provider; integrate its client so `window.arftechAuth` exposes `signIn()`, `getAccessToken()`, and `signOut()`.
3. Set `identityProviderConfigured: true` only after that integration is complete.
4. Configure the API's issuer, audience, JWKS URL, CORS allow-list and database secrets in the hosting environment.
5. Provision staff identities through a controlled administrative process; do not expose public staff registration.
6. Verify the dashboard with test accounts for admin, staff and viewer roles before launch.

The dashboard does not store access tokens in browser storage. It requests a short-lived access token from the identity-provider client for API calls. The static dashboard page may be publicly reachable, but all operational data and changes remain protected by API authentication and role checks. Do not treat a hidden URL or `noindex` metadata as an access-control measure.

## Database

See `database/README.md`, `database/001_initial_enquiries.sql`, and `database/002_staff_access_audit.sql`. No database is provisioned by this repository. Apply reviewed migrations to a non-production database first.

## Security and launch guardrails

- No BVN, NIN, identity documents, passwords, or payment credentials in the enquiry workflow.
- Configure exact CORS origins, HTTPS, verified database TLS, backups and retention.
- Keep staff identity provisioning restricted to designated company administrators.
- Audit status changes in the same database transaction as the update.
- Add integration tests against disposable PostgreSQL and an OIDC test issuer before production.
- Do not connect the public website form or enable real customer-data handling until the privacy notice, access controls and production deployment have been reviewed.

## Commands

- `npm run typecheck`
- `npm test`
- `npm run build`
