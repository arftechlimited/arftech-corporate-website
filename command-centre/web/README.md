# ARFTECH Command Centre web interface

This is a static, dependency-free interface scaffold for the internal Command Centre.

## Current behaviour
- Responsive navigation for executive overview, all eight approved divisions and corporate workspaces.
- Does not invent metrics or display sample records as company data.
- Checks the API `/healthz` endpoint for process availability only.
- Does not collect credentials, store bearer tokens or bypass the API's identity controls.
- Explicitly labels data as unavailable until the identity provider and PostgreSQL repositories are configured.

## Local preview
Serve this directory with any static HTTP server, for example:

```sh
npx serve .
```

The interface expects to be hosted behind the eventual authenticated Command Centre application gateway. Do not expose operational data through a public static deployment. Before production use, implement the chosen OIDC browser flow, secure session handling, CSRF protections where applicable, API origin configuration, CSP review, and role-aware route/navigation rendering. API authorization remains authoritative.

## Current status
Interface scaffold only. Not a production login or connected operational dashboard.

## Authentication and user administration interface

The browser interface now includes:
- A same-origin link to `GET /auth/oidc/login`, session-aware identity status and CSRF-protected logout through `POST /auth/logout`.
- A user-administration navigation item visible only when `GET /api/me` confirms the `super_admin` role.
- A directory backed by `GET /api/admin/users`.
- Provisioning through `POST /api/admin/users`, role replacement through `PUT /api/admin/users/:userId/roles`, and activation/suspension through `PATCH /api/admin/users/:userId/status`.
- CSRF tokens copied from the first-party `__Host-arftech_csrf` cookie into the `X-CSRF-Token` header for unsafe requests.

The interface deliberately uses same-origin requests with `credentials: same-origin`. The production API service serves this directory from `command-centre/web` on the same HTTPS origin as the API and OIDC routes. Use the Command Centre API service URL for the internal workspace; do not use the public corporate website's static-hosting origin as an authenticated gateway. Do not publish this directory as a separate public operational admin portal or configure cross-origin cookie sharing as a shortcut. The UI hides administrative navigation for non-super-admin users, but API authorization is the security boundary.

The provisioning form accepts the exact OIDC subject and currently assigns one role at a time; the API supports multiple role assignments. Role replacement replaces the existing role set, so confirm carefully before submitting. A division ID is required for division-lead assignment and must already exist and be active.

## Deployment gate

This is an implemented frontend source, not a live production Command Centre deployment. Before real use, deploy the API and web interface behind one HTTPS origin, configure the selected OIDC provider and production environment secrets, provision PostgreSQL and approved administrator accounts, then test login, CSRF, user suspension/session revocation and role changes in a non-production environment. No public corporate-site route exposes this administration screen.
