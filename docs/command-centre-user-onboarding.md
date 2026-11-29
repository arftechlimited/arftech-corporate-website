# Command Centre user onboarding operations

## Purpose
The onboarding register lets an organisation super administrator prepare, track, revoke and complete access onboarding for an existing identity-provider account. It is not public registration and does not create passwords or identity-provider accounts.

## Lifecycle
1. A super administrator creates an invitation for an email address and one or more approved role assignments. Invitations expire after 1–168 hours (the interface offers 24 hours, 72 hours or 7 days).
2. The invitation is visible only inside the authenticated organisation. A second active invitation for the same organisation, email and configured OIDC issuer is rejected.
3. The administrator delivers the invitation details manually through an approved communication channel. The platform does not send email, SMS or external notifications as part of this workflow.
4. Before activation, an administrator must independently verify that the recipient controls an existing account at the configured identity provider and that the provider account's verified email matches the invitation email. The administrator then enters the exact OIDC subject (sub) and confirmed display name.
5. Provisioning atomically creates the platform user, active organisation membership and requested roles, marks the invitation accepted, and writes an audit event. The new user can then sign in through OIDC.
6. A pending invitation can be revoked by a super administrator. Accepted and revoked invitations cannot be replayed. Expired invitations cannot be provisioned.

## Security and operational boundaries
- Invitation records are tenant-scoped; all list, create, provision and revoke operations require the super_admin role and active organisation membership.
- The database stores no invitation bearer token, password, or identity-provider credential.
- Identity subject uniqueness is enforced by the platform identity key (provider + subject).
- Role and active division assignments are validated before invitation creation and again during provisioning.
- The operation does not auto-assign identity-provider groups or create an account at the provider.
- The UI explicitly asks the administrator to confirm independent identity and email verification. This is a controlled administrative workflow, not a cryptographic self-service email acceptance link.
- All lifecycle changes are written to the organisation audit register.
- No production database migration is applied by this change. Apply migrations only through the approved backup and production change process.
