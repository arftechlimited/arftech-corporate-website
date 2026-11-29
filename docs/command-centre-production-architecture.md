# Command Centre production architecture decision record

**Status:** Proposed — implementation remains blocked on identity-provider and database-host approval  
**Scope:** Internal ARFTECH Command Centre only  
**Security posture:** Fail closed; no production access until all launch gates pass

## 1. Current verified baseline

- The API has a provider-neutral OIDC JWT verifier and protected routes fail closed while identity configuration is absent.
- The API has domain contracts, role/division checks, PostgreSQL repository implementations for several workspaces, and thirteen ordered SQL migrations (0001–0013), including a hashed opaque-session store schema.
- The static web interface is a navigation and presentation scaffold. It is not a login application and does not hold credentials or tokens.
- No production identity tenant, PostgreSQL instance, connection pool, migration execution, or live operational dataset is configured.
- The public corporate website and internal Command Centre must remain separate deployment surfaces. Never publish the internal web directory as a public static path.

## 2. Recommended target architecture

Use a browser-facing Backend-for-Frontend (BFF) session boundary in front of the private API:

1. **Browser:** serves the Command Centre UI; no long-lived access or refresh tokens in localStorage/sessionStorage.
2. **BFF / application gateway:** performs the OIDC authorization-code flow with PKCE, validates state and nonce, exchanges codes server-side, and maintains an opaque server-side session.
3. **Browser session:** HttpOnly, Secure, appropriately scoped SameSite cookie; rotate session identifiers after authentication and privilege changes; enforce CSRF protection on state-changing requests.
4. **API:** accepts only verified, short-lived access tokens or a cryptographically trusted internal identity assertion from the BFF. Keep API authorization authoritative; UI visibility is never an authorization boundary.
5. **Identity administration:** roles, organisation membership and division/project scopes are assigned by trusted administrators, never self-selected from browser input.
6. **PostgreSQL:** private network access, TLS where supported, least-privilege runtime role, separate migration role, backups and tested restore procedure.
7. **Audit:** record security-relevant actions with actor, organisation, event, target and timestamp. Avoid logging tokens, secrets or unnecessary personal data.

## 3. Identity-provider acceptance criteria

No provider is selected by this record. Evaluate candidates against these required capabilities before connecting one:

- Standards-based OIDC discovery and JWKS; stable issuer and audience.
- Authorization Code + PKCE, state and nonce validation, secure logout and session revocation controls.
- MFA enforcement and administrative recovery controls.
- Server-side custom claims or a trusted provisioning mechanism for platform roles and organisation/division scopes.
- User lifecycle controls (invite, disable, suspend, revoke sessions) and auditable administrator actions.
- Data-processing terms, data residency/transfer assessment, support model and transparent free/paid limits.
- No dependency on end-user editable metadata for privileged claims.

The API verifier is a token-verification component, not a complete browser login/session implementation. It enforces HTTPS issuer/JWKS configuration, strict identity/scope claim validation, RS256/ES256, and a 15-minute maximum token age. Provider-specific claim mapping, key rotation, MFA policy and negative signature/issuer/audience tests remain mandatory.

A PostgreSQL session-store primitive now issues high-entropy opaque session and CSRF tokens, persists only SHA-256 digests, enforces bounded session lifetimes, resolves only unexpired/non-revoked sessions, verifies CSRF tokens in constant time, and supports single-session and identity-wide revocation. Migration 0013 adds the session table and indexes. This is a storage/security primitive only: it is not yet wired to an OIDC authorization-code callback, browser cookies, a BFF route, or a production identity lifecycle.

## 4. Database-host acceptance criteria

Do not create or upgrade a paid resource without explicit approval. Before selecting a host, confirm:

- Total monthly cost, free-tier limits, idle/sleep behaviour and backup/restore charges.
- PostgreSQL version, private connectivity, TLS, connection limits and connection pooling.
- Automated backups, point-in-time recovery availability, retention and restore testing.
- Region and cross-border data-transfer implications.
- Ability to run migrations through a separate, controlled deployment step.
- Runtime credentials can be rotated without committing secrets to GitHub.

Use separate development/staging/production databases. Never test destructive migrations against production.

## 5. Database integration sequence

1. Reconcile all twelve migrations against repository SQL assumptions; run them from an empty disposable PostgreSQL database.
2. Add a migration ledger and a deterministic migration command that refuses out-of-order or checksum-changed migrations. (Implemented; current schema includes migrations 0001–0013.)
3. Add a bounded PostgreSQL pool with TLS/configuration validation, startup failure on partial configuration, and graceful shutdown.
4. Inject real repositories only when a database connection is configured; retain fail-closed responses otherwise.
5. Add integration tests for tenant isolation, division scope, role boundaries, transactions, triggers and audit atomicity.
6. Test backup restoration and operational recovery before any live company records are entered.

## 6. Go-live gates

- [ ] Identity provider selected and approved; MFA and trusted role provisioning verified.
- [ ] BFF login/logout and secure cookie handling implemented; session rotation, CSRF and session revocation wired end-to-end and tested (session storage primitive exists, browser flow remains outstanding).
- [ ] PostgreSQL host and recurring cost approved; backups and restore tested.
- [ ] All migrations apply cleanly to a fresh database and pass schema/integration tests.
- [ ] Tenant isolation and privilege-escalation tests pass.
- [ ] Secrets stored only in the hosting provider's secret manager.
- [ ] API and BFF deployed privately with HTTPS, security headers, rate limits and monitoring.
- [ ] Initial administrators and staff provisioned through a reviewed process.
- [ ] Privacy notice, retention policy, incident response and access review approved.

## 7. Explicit non-goals until approval

Do not create a demo administrator, public sign-up, hard-coded production credentials, fabricated company metrics, live payroll, BVN/NIN collection, or a publicly accessible operational dashboard. Do not represent internal approval states as legally signed contracts or electronic signatures.

## 8. Immediate decision required before live integration

The next implementation step that connects browser authentication requires two business decisions: (a) which OIDC identity provider ARFTECH approves, and (b) which PostgreSQL host/budget ARFTECH approves. The provider-neutral session store and token validation can be tested without either decision; do not expose login routes or provision paid services by assumption. Engineering can continue with provider-neutral tests and schema reconciliation while these remain undecided; no paid service should be provisioned by assumption.
