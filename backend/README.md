# ARFTECH Platform API

Node.js 20+ / Express API foundation for ARFTECH's corporate enquiry and internal operations workflow.

## Local development

1. Copy `.env.example` to `.env`.
2. Run `npm install`.
3. Run `npm run dev`.

Liveness: `GET /api/v1/health`. Readiness: `GET /api/v1/health/ready` (returns HTTP 200 only when PostgreSQL is reachable; otherwise HTTP 503). Public enquiry intake: `POST /api/v1/enquiries`.

## Internal administration API

- `GET /api/v1/admin/enquiries?status=new&limit=25&offset=0` — staff enquiry inbox.
- `PATCH /api/v1/admin/enquiries/:id/status` — staff/admin status update; body: `{"status":"in_progress"}`.
- `GET /api/v1/admin/projects?status=reviewing&limit=25&offset=0` — protected project pipeline.
- `POST /api/v1/admin/projects` — create a project from an existing enquiry; body: `{"enquiryId":"<uuid>","serviceArea":"Cloud services","projectSummary":"A sufficiently detailed project scope...","estimatedBudgetRange":"₦1m–₦2m","targetStartDate":"2027-01-15"}`.
- `GET /api/v1/admin/organisations?search=...&limit=25&offset=0` — protected organisation directory with enquiry counts.
- `POST /api/v1/admin/organisations` — create an organisation; body: `{"name":"Example Organisation","organisationType":"business","website":"https://example.org"}`.
- `PATCH /api/v1/admin/enquiries/:id/organisation` — link an enquiry to an organisation; body: `{"organisationId":"<uuid>"}`; send `null` to unlink.
- `GET /api/v1/admin/projects/:id/activity` — latest 100 project activity events.
- `PATCH /api/v1/admin/projects/:id/status` — staff/admin status update; body: `{"status":"in_delivery","note":"Delivery kickoff approved."}`.
- `GET /api/v1/admin/overview` — protected enquiry and project summary metrics.

Admin endpoints require a valid OIDC bearer token and an active identity pre-registered in `staff_users`. Roles are `admin`, `staff`, and `viewer`; viewers can read but cannot change records. JWT signatures are verified using the configured JWKS endpoint, including issuer and audience. Staff access is denied by default when the identity is not in the registry. No local passwords are stored.

Configure `STAFF_OIDC_ISSUER`, `STAFF_OIDC_AUDIENCE`, and `STAFF_OIDC_JWKS_URL` only after ARFTECH selects and configures an identity provider. Keep all settings in hosting secrets, not Git.

## Controlled staff provisioning

There is no public staff registration endpoint. A designated database operator must first apply the migrations, then obtain the exact `iss` and `sub` claims from the approved identity provider for the staff member. Do not use a display name or email as the OIDC subject.

With `DATABASE_URL` configured in a trusted operator environment, run:

```bash
npm run provision:staff -- --issuer "https://identity.example.com/" --subject "provider-subject" --email "staff@example.com" --role viewer
```

Replace the example values with the exact issuer and subject from the verified ID token. Choose the least-privileged role: `viewer` for read-only access, `staff` for operational updates, or `admin` only for designated administrators. The command inserts one registry entry and refuses duplicates without changing an existing account. It does not create an identity-provider account or grant access to anyone who cannot authenticate with that provider. Keep database credentials out of shell history, source control and chat. For a role change or deactivation, use a reviewed database change with an audit record; do not delete staff rows because audit history references them.

## Internal dashboard

The isolated dashboard shell is at `/admin/` and is not linked from the public company navigation. It includes overview metrics, enquiry management, project pipeline and project activity views.

Before enabling staff access:
1. Deploy the API over HTTPS and set `admin/config.js` `apiBaseUrl` to its API origin.
2. Select and configure an approved OIDC identity provider; integrate its client so `window.arftechAuth` exposes `signIn()`, `getAccessToken()`, and `signOut()`.
3. Set `identityProviderConfigured: true` only after that integration is complete.
4. Configure the API's issuer, audience, JWKS URL, CORS allow-list and database secrets in the hosting environment.
5. Provision staff identities using the controlled process above; do not expose public staff registration.
6. Verify the dashboard with test accounts for admin, staff and viewer roles before launch.

The dashboard does not store access tokens in browser storage. It requests a short-lived access token from the identity-provider client for API calls. The static dashboard page may be publicly reachable, but all operational data and changes remain protected by API authentication and role checks. Do not treat a hidden URL or `noindex` metadata as an access-control measure.

## Database

See `database/README.md`, `database/001_initial_enquiries.sql`, and `database/002_staff_access_audit.sql`. No database is provisioned by this repository. Apply reviewed migrations to a non-production database first.

## Staging and release

Follow [`docs/STAGING-AND-RELEASE-RUNBOOK.md`](../docs/STAGING-AND-RELEASE-RUNBOOK.md) before provisioning staging resources or preparing a release. The runbook is a checklist, not approval to create paid infrastructure or deploy production.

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
- `npm run provision:staff -- --issuer ... --subject ... --email ... --role viewer`


### Staff access lifecycle

Administrators can review the staff registry with `GET /api/v1/admin/staff?search=&limit=50&offset=0` and update a staff member with `PATCH /api/v1/admin/staff/:id`.

Example body:

```json
{ "role": "viewer", "isActive": true }
```

Only administrators can access these endpoints. Changes are written to the audit trail in the same transaction. The API prevents an administrator from demoting or deactivating their own account and prevents removal of the final active administrator. Staff identities must still be created through the controlled `npm run provision:staff` CLI after the identity provider has issued the user's subject identifier.


### Audit log

Administrators can review recent staff and operational changes with `GET /api/v1/admin/audit?eventType=&limit=50&offset=0`. The response includes event type, resource, actor email and role, event metadata, and timestamp. The endpoint is restricted to the admin role; viewers and operational staff cannot access it.
