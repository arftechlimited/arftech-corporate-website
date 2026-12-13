# Command Centre: customer saved-address visibility

## Goal

Provide authorised Command Centre administrators with a current, read-only view of saved Unique Store delivery addresses for both guest customers and signed-in customers. Address edits must be reflected by the next refresh. This is an operational view, not a second address store.

## Data sources

The customer platform remains the source of truth:

- Guest addresses: `public.guest_store_shipping_addresses` (`address` JSONB, `created_at`, `updated_at`, `expires_at`). The capability token is stored only as a SHA-256 digest and must never be returned or exposed.
- Registered customers: `public.customer_profiles` shipping columns (`shipping_recipient_name`, `shipping_phone_number`, `shipping_address_line1`, `shipping_city`, `shipping_state`, `shipping_lga`, `shipping_postal_code`, `shipping_delivery_note`). Join to the verified account identity/email only after confirming the deployed Neon Auth schema and correct customer-to-user relationship.

Do not infer a guest-to-account match from email. Keep the two source records separate unless a future, explicit account-claim workflow establishes the relationship.

## Proposed request path

1. Command Centre browser calls its own API only: `GET /api/admin/customer-shipping-addresses`.
2. Command Centre API requires an authenticated `super_admin` principal. Reject other roles with 403.
3. Command Centre API calls a private customer-platform endpoint using a dedicated, independently configured service credential. Never forward a browser-supplied credential and never expose the service credential to the browser.
4. Customer platform validates the credential with constant-time comparison and returns a bounded, paginated result. It returns no guest capability token, auth token, payment data, or unrelated customer profile fields.
5. Command Centre records an audit event for each successful administrative read, including actor subject, action, request ID, result count, and timestamp; do not put address values in audit metadata.

## Response contract

Each row should contain only:

- `sourceType`: `guest` or `registered`
- a stable opaque record identifier (never a guest capability token)
- recipient name, email when available, phone
- street, city, state, LGA, postcode, delivery note
- `createdAt`, `updatedAt` and, for guest records, expiry
- account/customer reference only where it is safe and useful for support

Use cursor pagination with a conservative page limit (for example, 50; hard maximum 100). Support server-side search on recipient/email/phone/state/LGA with input length limits. Do not return expired guest records. Set `Cache-Control: no-store`.

## Command Centre UI

Add a **Customer Saved Addresses** workspace and navigation item visible only to `super_admin`. Load data only when the workspace is opened. Show source type clearly (Guest / Registered), latest update time, and a refresh control. Search and pagination must be server-side. Display an explicit empty state and a safe unavailable state. Refresh retrieves the latest source-of-truth records; no local copy or browser storage of addresses.

## Security and privacy requirements

- Full address visibility is limited to `super_admin`; executives and ordinary staff do not inherit access.
- Use a dedicated service secret of at least 32 random bytes, stored only as a platform secret in each service. Do not reuse the Store operations secret.
- Rate-limit the admin endpoint and internal endpoint; reject missing/invalid credentials.
- No CORS exposure for the internal endpoint; it is server-to-server only.
- Do not log request/response bodies, addresses, email, phone, capability tokens, or service credentials.
- Audit each successful read without recording PII.
- No writes, address edits, exports, bulk downloads, or cross-customer linking in this feature.
- No address data in browser localStorage, analytics, error telemetry, or client-side debug logs.

## Rollout gates

1. Confirm the production guest email field is deployed (platform PR #121) before relying on guest email.
2. Confirm the registered customer email join against the actual production Neon Auth schema; do not guess table names or join keys.
3. Implement platform internal endpoint and unit tests for authentication, pagination, expiry filtering, guest/registered separation, and PII minimisation.
4. Implement Command Centre server-to-server client, role-protected API, and audit tests.
5. Implement role-hidden UI and browser tests.
6. Open review PRs; do not deploy or enable production access until checks pass and the integration has been reviewed.

## Non-goals

This feature does not alter Store checkout, Paystack, Wallet, delivery quotes, customer address editing, guest capability handling, or customer account authentication. It does not copy addresses into the Command Centre database.


## Implementation milestone (draft, not production-enabled)

The first application implementation is now in this review branch:

- Command Centre browser workspace: **Customer Saved Addresses**, visible only to super_admin.
- Browser calls only the Command Centre API route: GET /api/admin/customer-shipping-addresses.
- Command Centre API proxies server-to-server to GET /api/internal/admin/customer-shipping-addresses.
- The platform endpoint requires the dedicated CUSTOMER_ADDRESSES_ADMIN_SECRET header and uses constant-time comparison. Command Centre uses the same dedicated value as CUSTOMER_ADDRESSES_ADMIN_SECRET; it is never sent to the browser.
- The platform response uses HMAC-derived opaque record IDs, excludes expired guest records, includes verified account email only, and never returns customer IDs or guest capability-token digests.
- Search and bounded pagination are handled server-side; responses use Cache-Control: no-store.
- Successful address reads create an additional audit event with the result count only; address values are not placed in audit metadata.
- The view provides refresh, search, guest/registered labels, current address details and last-updated timestamps.

Review branches:
- Platform endpoint: https://github.com/arftechlimited/arftech-platform/pull/122
- Command Centre UI/API: https://github.com/arftechlimited/arftech-corporate-website/pull/270

Both changes remain review-only. Do not merge, configure the dedicated secret, or enable the workspace in production until CI passes, the secret is provisioned independently in both services, and the end-to-end access test confirms that non-super-admins are denied. No customer address rows have been copied into the Command Centre database.
