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
