# ARFTECH Command Centre API

Private API foundation for the separate Command Centre application.

## Current state

This is a development foundation only. It is not connected to an identity provider or database and must not be deployed as a production admin system. There is deliberately no public registration, password login, demo administrator or seeded user.

## Division catalogue

The API source of truth now mirrors the eight published capability divisions on the ARFTECH corporate services page. Division visibility is filtered by assigned division IDs unless the authenticated principal has organisation-wide executive or super-administrator access.

## Local development

Requirements: Node.js 20 or later.

```sh
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

Health check: `GET /healthz`.

Protected `/api/*` endpoints deliberately fail closed with `503 identity_provider_not_configured` until a real token verifier is integrated. Do not weaken this behavior to make a demo login work.

## Security baseline

- Helmet security headers and bounded JSON request bodies.
- Rate limiting on API requests.
- No wildcard CORS access.
- Typed principal and role model.
- Server-side role and division-scope middleware.
- Request audit middleware emits minimal metadata (actor, route template, method, outcome, request ID and limited client metadata); it never records request bodies, query strings, cookies or bearer tokens.
- Audit persistence is injected through an explicit sink; no database or in-memory fake audit store is enabled by default.
- Authentication is deny-by-default until an approved identity provider is integrated.
- No secrets, customer data or production credentials belong in this repository.

## Next integration gates

1. Select and configure a managed identity provider with MFA and verified token issuer/audience.
2. Implement and test the token verifier; validate signature, issuer, audience, expiry and relevant claims.
3. Add PostgreSQL only after reviewing plan, recurring cost, region and backup requirements.
4. Connect a durable audit sink with alerting and retention controls; the request audit abstraction is in place but no events are persisted until a sink is configured.
5. Apply reviewed migrations and implement server-side data access policies.
6. Add automated tests, dependency review and deployment health checks before production.

The API is intentionally separate from the public static corporate website.
