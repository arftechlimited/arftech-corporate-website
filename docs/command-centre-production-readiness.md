# Command Centre production readiness preflight

## What the preflight does
The API includes a provider-neutral configuration evaluator in `src/operations/production-readiness.ts`. It validates the shape and completeness of production environment configuration without making network calls or connecting to a database. It returns only status codes and human-readable guidance; it never returns environment values, URLs, usernames, passwords, API keys or encryption material. It is a code-level preflight, not proof that a provider account, database, DNS record, sender domain or credential works.

Run it through the automated API test suite:
```sh
npm test
npm run typecheck
npm run build
```

## Required production configuration
Configure these as encrypted environment variables on the API service, not in source control:

- `DATABASE_URL`: production PostgreSQL connection string.
- `PGSSL=true`: verified TLS for PostgreSQL where supported by the managed database.
- `OIDC_ISSUER`: exact issuer URL from the identity provider.
- `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`: confidential web application credentials.
- `OIDC_REDIRECT_URI`: registered callback, ending in `/auth/oidc/callback`.
- `OIDC_POST_LOGIN_REDIRECT_URL`: HTTPS Command Centre application URL.
- `OIDC_TRANSACTION_ENCRYPTION_KEY`: 32 cryptographically random bytes encoded as exactly 64 hexadecimal characters. Keep stable across restarts and protect as a secret.

The callback and post-login URL must have the same origin because the browser session uses host-only `__Host-` cookies. Register the exact callback URI at the identity provider. The provider must support OpenID Connect Authorization Code flow, PKCE S256, and a verified email claim for invitation acceptance. Enforce MFA and appropriate sign-in policies at the identity provider.

Optional bearer-token verification uses `OIDC_AUDIENCE` and `OIDC_JWKS_URL` together with `OIDC_ISSUER`. The browser Command Centre uses the cookie-backed session flow; do not enable bearer verification merely to make the readiness indicator green.

## Invitation email
To enable Resend, configure both `RESEND_API_KEY` and `EMAIL_FROM`. Verify the sender domain in Resend, publish the DNS records it supplies, and send a controlled test to an authorised mailbox. If email is not configured, invitations remain usable through the administrator's one-time manual delivery link. Never paste API keys into chat, issues, source files or logs.

## Safe activation sequence
1. Select an OIDC provider and create a confidential web application; do not use a public SPA client.
2. Provision a production PostgreSQL database and confirm backups, network access, TLS and restore procedure.
3. Set the environment variables in the hosting provider's secret manager; do not place secrets in GitHub.
4. Verify the exact callback URI and same-origin post-login URL.
5. Run the automated migration workflow against a disposable PostgreSQL instance first.
6. Schedule a production backup and obtain explicit change approval before running any production migration. The repository's production migration guard must remain enabled.
7. Deploy the API and verify `/healthz` and `/readyz`; then test OIDC sign-in, logout, CSRF rejection, invitation acceptance, role scoping and audit events with controlled accounts.
8. Configure Resend only after domain verification; verify a delivery and failure path.

## Current activation boundary
This preflight does not provision a database, choose an identity provider, create secrets, apply migrations, change Render plans, or send email. No production service should be treated as activated until the provider credentials and database are supplied and the end-to-end checks above pass.
