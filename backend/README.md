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
