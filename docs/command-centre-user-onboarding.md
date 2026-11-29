# Command Centre user onboarding operations

## Purpose
The onboarding register provides controlled, organisation-scoped invitations. New users do not create passwords or self-assign access. Activation requires a one-time invitation plus successful sign-in at the configured OpenID Connect identity provider.

## Invitation lifecycle
1. A super administrator creates an invitation for a normalized email address, permitted role assignments and an expiry from 1 to 168 hours. Invitations cannot grant super-admin privileges.
2. The API generates a cryptographically random 256-bit token. Only its SHA-256 digest is stored in PostgreSQL. The plaintext token is disclosed once to the authenticated administrator only when email delivery is not configured or fails.
3. If Resend is configured, the API sends a transactional invitation email. The email contains a link with the token in the URL fragment, so browsers do not send the token in the HTTP request URL or referrer. Resend's email ID and delivery state are recorded, and the provider request uses an invitation-specific idempotency key.
4. If email delivery is not configured or fails, the administrator receives a one-time acceptance link to copy and deliver through an approved channel. The plaintext token is not stored or retrievable later.
5. The recipient opens the link and selects secure sign-in. The browser sends the token in a same-origin POST body; the API hashes it and binds the digest to the short-lived OIDC authorization transaction and browser-binding cookie.
6. The callback validates OIDC signature, issuer, audience, nonce, PKCE, state and browser binding. It additionally requires `email_verified === true` and an email claim that matches the invited address after normalization.
7. In one PostgreSQL transaction, the API locks and consumes the invitation, creates the platform identity, active organisation membership and approved roles, clears the invitation token digest, and writes an audit event. A replay, expired/revoked token, unverified email, mismatched email or already-provisioned identity is rejected.
8. Administrators can revoke pending invitations. Expired, revoked and accepted invitations remain visible in the register.

## Optional Resend configuration
Set both `RESEND_API_KEY` and `EMAIL_FROM` on the API service to enable email delivery. The configured sender domain must be verified with Resend. Leave both unset to use the manual one-time link fallback. The service also requires complete OIDC browser-login configuration and a valid HTTPS `OIDC_POST_LOGIN_REDIRECT_URL`. The OIDC callback URL and application URL must share the same origin because session cookies are host-only and SameSite=Lax.

Resend's API uses `POST https://api.resend.com/emails`, bearer authentication and supports an `Idempotency-Key` header. See the [Resend email API documentation](https://resend.com/docs/api-reference/emails/send-email).

## Security and operational boundaries
- Invitation listing, issuance and revocation require a super-admin and active organisation membership.
- Invitation token hashes and OIDC transaction state are stored only in digest form; plaintext invitation tokens are never persisted.
- OIDC transactions are short-lived and single-use, with state hash, browser binding, encrypted PKCE verifier and invitation digest.
- The API does not create identity-provider accounts or bypass the provider's MFA and authentication policy.
- No public registration, local password, or self-service role selection exists.
- No production database migration or provider secret has been configured by this code change. Apply migrations only through the approved production backup and change process.
