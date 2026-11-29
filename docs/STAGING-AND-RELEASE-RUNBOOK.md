# ARFTECH staging and release runbook

This runbook is a deployment gate for the API and internal operations dashboard. It does not authorize a production deployment, paid service, or use of real customer information.

## 1. Current release boundary

- The API and dashboard are developed on `development/backend-foundation`.
- The public company website is served independently from `main`.
- No production database, OIDC tenant, staff accounts, or production secrets are configured by this repository.
- Do not merge this pull request or connect the public enquiry form until the release gates below are approved.

## 2. Select staging resources

Before creating resources, the company must approve:
- Hosting provider, region, service plan, monthly cost ceiling, and billing owner.
- PostgreSQL plan, storage/backup policy, recovery point objective, and recovery time objective.
- OIDC provider, tenant, callback URLs, logout URLs, and administrator ownership.
- Staging API hostname and exact dashboard origin.

Use a separate staging database and identity-provider application. Never point staging at production data. Do not enable automatic paid upgrades or autoscaling without a cost limit and approval.

## 3. Required API environment

Set these as encrypted environment secrets in the staging host, not in Git:
- `NODE_ENV=production`
- `PORT` to the port assigned by the host
- `CORS_ORIGINS` to the exact HTTPS dashboard/site origins that are permitted; do not use a wildcard
- `DATABASE_URL` to the staging PostgreSQL connection string
- `DATABASE_SSL=true` when the provider requires TLS and supplies a certificate chain trusted by Node.js
- `STAFF_OIDC_ISSUER` to the exact issuer claim
- `STAFF_OIDC_AUDIENCE` to the API audience
- `STAFF_OIDC_JWKS_URL` to the provider's HTTPS JWKS endpoint

Do not paste credentials, tokens, private keys, BVN/NIN, or real customer information into issues, commits, chat, or logs. Confirm the database provider's TLS requirements before setting the SSL flag; do not disable certificate verification to work around a certificate error.

## 4. Database migration and staff setup

1. Create a new empty staging database.
2. Apply migrations in order: `001_initial_enquiries.sql`, then `002_staff_access_audit.sql`.
3. Verify migration idempotency and constraints using the CI migration checker.
4. Configure the OIDC staging app and verify the issuer, audience, JWKS signature and claims.
5. Provision one designated staging administrator using the controlled `npm run provision:staff` process.
6. Provision separate staff and viewer test identities. Use least privilege.
7. Confirm inactive users and unregistered identities are denied.

Do not provision a real staff account until the company has approved the identity provider and access owner.

The enquiry endpoint currently uses the default in-process rate-limit store. This is suitable for the current single-process development/test setup only: counters reset on restart and are not shared across multiple instances. Before running multiple API instances, configure a supported shared rate-limit store (for example, the approved Valkey/Redis service) and test that limits are enforced across instances. When deployed behind a reverse proxy, configure Express proxy trust only for the exact trusted proxy hop count confirmed for that hosting path; do not blindly trust arbitrary forwarded headers.

## 5. Required staging tests

- `GET /api/v1/health` returns 200 while the process is running.
- `GET /api/v1/health/ready` returns 200 with database connectivity and 503 without it.
- Invalid CORS origins are rejected.
- Unauthenticated admin requests are rejected.
- Admin, staff, and viewer permissions match the documented role matrix.
- Staff cannot access the admin-only audit endpoint or change roles.
- The final active administrator cannot be demoted or deactivated.
- Enquiry validation, rate limits, organisation linking, project creation, status changes and audit records work.
- Database unavailability fails closed and does not report successful enquiry persistence.
- Shutdown closes HTTP and PostgreSQL connections cleanly.
- Dashboard sign-in, sign-out, token expiry, refresh and error states are tested with staging identities.
- Logs do not contain access tokens, secrets, or unnecessary personal information.

Use synthetic test records only. Remove test data after acceptance.

## 6. Privacy, operations and recovery gates

Before any public customer-data handling:
- Publish and approve a privacy notice and contact-form consent language.
- Define purpose limitation, data minimisation, retention period, deletion process and access request handling.
- Name the data owner and incident-response contact.
- Restrict database and hosting console access to named operators; enable MFA.
- Configure automated backups and perform a restore test.
- Configure monitoring and alerts for API errors, database availability, failed authentication and unusual enquiry volume.
- Document incident escalation and credential rotation.
- Review Nigerian data-protection obligations with qualified counsel or the responsible privacy professional.

## 7. Production release checklist

Production release requires explicit company approval of all of the following:
- [ ] Staging acceptance evidence reviewed
- [ ] Privacy and retention policy approved
- [ ] Hosting and database costs approved
- [ ] Production OIDC tenant and staff access approved
- [ ] Backup and restore test passed
- [ ] Security review completed
- [ ] Public website form integration reviewed
- [ ] Pull request approved and merged
- [ ] Production deployment and rollback owner assigned

Until every applicable gate is checked and approved, keep the backend isolated and the live website unchanged.
