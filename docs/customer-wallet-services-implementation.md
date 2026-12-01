# ARFTECH customer accounts, wallet and Unique Services

## Objective

Extend the existing ARFTECH corporate website and Command Centre API. Do not create a second application, a separate customer hosting service, or a separate customer-facing database.

Keep the existing public Unique Store catalogue and direct enquiry flow available without an account. Introduce optional customer accounts for actions that move money or create paid orders.

## Approved customer experience

1. Public visitors can browse Unique Store and submit the existing direct enquiry form without registering or signing in.
2. Customers create an account with email and password, verify their email address, sign in, and recover forgotten passwords.
3. An authenticated customer can view one ARFTECH Wallet shared by Unique Store and Unique Services.
4. Customers fund the wallet through Paystack.
5. Customers can use the same wallet balance to pay for eligible Unique Store orders and Unique Services transactions.
6. Customers can view their own orders, service requests, wallet credits, wallet debits and transaction statuses.
7. Customer access must remain separate from the existing staff/Command Centre identity and role system. A customer must never gain staff access by registering.

## Existing project facts

- Public website: static HTML/CSS/JavaScript hosted on Render Static Site at https://arftech.com.ng/.
- API: existing Node.js/TypeScript Express application under `command-centre/api`.
- Database: existing PostgreSQL integration through `DATABASE_URL`.
- Existing public catalogue endpoint: `GET /public/catalogue/products`.
- Existing Store enquiry flow remains public and must not be replaced by a mandatory login.
- Store payment is currently disabled; the existing catalogue schema has a `payment_enabled` gate.
- Render service is configured on the free plan. Do not change plan, add paid services, or enable paid infrastructure without explicit approval.

## Architecture

Use the existing Command Centre API and existing PostgreSQL database. Add a separate customer identity boundary and customer-specific tables/routes. Do not reuse staff roles, staff invitations, or staff identity records for public customers.

### Customer identity and sessions

- Email address is the customer sign-in identifier and must be normalized and unique.
- Store passwords using a modern, salted password hash (Node.js built-in scrypt is available; never store plaintext or reversible passwords).
- Verify email ownership before enabling wallet funding or purchases.
- Use opaque, cryptographically random session tokens; store only token hashes server-side.
- Use Secure, HttpOnly, SameSite cookies, expiry and server-side revocation.
- Apply rate limits to registration, sign-in, verification and password recovery.
- Password reset and verification tokens must be single-use, time-limited and stored hashed.
- Customer endpoints must not accept a customer ID from the browser as authority; derive the customer from the verified session.
- Do not expose customer endpoints to staff authentication by accident.

### Wallet ledger

The wallet is an internal ARFTECH customer balance, not a bank account or a provider wallet.

- Store balances in NGN using integer kobo (or exact PostgreSQL numeric arithmetic); never use JavaScript floating-point arithmetic for money.
- Maintain an append-only, auditable ledger of credits and debits.
- Enforce non-negative available balances and idempotency for every financial operation.
- Lock the wallet row and perform balance changes and ledger insertion in one database transaction.
- Never let the browser set or update a balance.
- Show a balance derived from trusted server-side ledger/account data.
- Keep customer wallet funds separate from ARFTECH's own SMEAPI provider balance.
- Do not add cash withdrawals, customer-to-customer transfers or a bank-like feature in the initial release.

### Paystack funding

- Backend initializes Paystack transactions using server-side secret credentials.
- Browser receives only the checkout authorization URL/reference returned by the backend.
- Credit the wallet only after server-side verification with Paystack and a valid, authenticated webhook event.
- Verify Paystack webhook signatures using the configured secret key.
- Confirm amount, currency, customer, reference and successful status before crediting.
- Enforce idempotency so webhook retries or browser refreshes cannot credit twice.
- Never trust a browser redirect or client-supplied payment status.
- Keep Paystack secret keys in Render environment variables, never in static JavaScript or Git.
- Support test mode first. Live transactions require a separate readiness review.

### Unique Store checkout

- Keep browsing and direct enquiries public.
- Require verified customer login for paid checkout.
- Only allow checkout for products explicitly approved, published, verified, payment-enabled and priced in NGN.
- Recheck product price and availability on the server at checkout; ignore client-submitted prices.
- Reserve/debit wallet funds atomically and create a traceable order.
- Handle cancellation, fulfilment and refunds with explicit ledger entries; never silently edit historical ledger entries.

### Unique Services and SMEAPI

- Add a simple Unique Services page with service categories and forms for the services actually supported by SMEAPI.
- Keep SMEAPI credentials and provider API calls on the backend only.
- Debit the customer wallet using a unique transaction reference and idempotency key.
- Track each request through pending, successful, failed or reversal-required states.
- If the provider fails, times out or returns an ambiguous result, do not permanently consume customer funds. Reconcile provider status before finalizing or reversing a debit.
- Keep ARFTECH's SMEAPI provider funding/balance separate from customer wallet balances.
- Do not guess SMEAPI endpoint URLs, authentication headers, request fields, response codes or service identifiers. Implement the provider adapter only after the actual SMEAPI API reference and sample request/response payloads are available.

### SMEAPI endpoint contract received

Base URL: `https://smeapi.com.ng/api/`

Authentication is server-to-server only:
- Header: `Authorization: Token <SMEAPI_API_KEY>`
- JSON requests use `Content-Type: application/json` and `Accept: application/json`.
- Store the rotated API key only in a private Render environment variable such as `SMEAPI_API_KEY`. Never commit it or send it to the browser.
- The API key included in the user's shared documentation message must be treated as compromised and reset in the SMEAPI dashboard before any integration testing.

Documented endpoints:
- `GET /catalog/` — live Cable TV providers/plans, electricity providers and Exam PIN providers with account-tier prices.
- `GET /user/` — authenticated SMEAPI account details and provider wallet balance.
- `GET /dataplans/` — live data plans and numeric plan IDs.
- `POST /status/` — reconcile a transaction using the exact original `ref`.
- `POST /data/` — `network`, `data_plan`, `phone`, optional `ported_number`, unique `ref`.
- `POST /airtime/` — `network`, `phone`, `amount`, optional `airtime_type` and `ported_number`, unique `ref`.
- `POST /cabletv/verify/` — `provider`, `iucnumber`.
- `POST /cabletv/` — `provider`, `plan`, `iucnumber`, `phone`, optional `subtype`, unique `ref`.
- `POST /electricity/verify/` — `provider`, `meternumber`, `metertype`.
- `POST /electricity/` — `provider`, `meternumber`, `metertype`, `phone`, `amount` (documented minimum ₦1,000), unique `ref`.
- `POST /exam/` — `provider`, `quantity` (1–20), unique `ref`.
- `POST /datapin/` — `network`, `data_plan`, `quantity` (1–1,000), `businessname`, unique `ref`.
- `POST /rechargepin/` — `network`, `amount`, `quantity` (1–1,000), `businessname` (or `name_on_card`), unique `ref`.
- `POST /bulksms/` — `sender` (max 12 chars), `message` (max 1,000 chars), `phone` (or `numbers`), unique `ref`.
- `POST /smile-data/` — `PhoneNumber`, optional `actype`, `BundleTypeCode`, unique `ref`.
- `POST /alphatopup/` — configured `amount`, `phone` (or `number`), unique `ref`.
- `POST /kirani/` — `plan_id` (or legacy `amount`), `number` (or `phone`), unique `ref`.
- `POST /nin/` — `nin` (11 digits), optional `slip`, unique `ref`.
- `POST /bvn/` — `bvn` (11 digits), optional `slip`, unique `ref`.
- `POST /pnv/` — `phone` (11 digits), optional `slip`, unique `ref`.
- `POST /tin/` — `tin` (TIN or CAC registration number), unique `ref`.
- `POST /v1/tin/register/` — individual registration fields (`type`, `nin`, `firstName`, `lastName`, `dateOfBirth`) or corporate fields (`type`, `rc`, `cac_type_id`), unique `ref`.

Provider response handling:
- Treat HTTP 200 as successful according to the supplied documentation.
- Treat HTTP 202 as processing/reconciliation: preserve the original reference and poll `POST /status/`; never resubmit the purchase with a new reference while the original is unresolved.
- Treat HTTP 400/422 as invalid request and 401 as invalid API key.
- Implement explicit handling for timeouts, unknown outcomes and provider reconciliation. Do not assume a network timeout means a failed purchase.
- Network IDs documented in the supplied guide: MTN=1, GLO=2, 9MOBILE=3, AIRTEL=4. Retrieve data plan IDs from `GET /dataplans/`; retrieve provider/plan IDs and prices from `GET /catalog/`. Do not hard-code dynamic catalogue IDs or prices.
- The documentation supplied does not include complete example response bodies for every endpoint. Before production, capture sanitized test responses for each service and implement response validation against the actual schemas.

Important provider-wallet distinction:
- `GET /user/` is a balance/account lookup, not a customer top-up endpoint.
- The supplied API documentation does not specify an SMEAPI wallet-funding endpoint. ARFTECH must maintain its own prefunded SMEAPI vendor balance using the funding method shown in the SMEAPI vendor dashboard. Do not invent an API route or assume customer Paystack payments automatically fund the SMEAPI provider wallet.
- ARFTECH's customer wallet ledger and ARFTECH's SMEAPI vendor balance are separate financial records.

Sensitive identity services:
- NIN, BVN, NIN-by-phone and TIN registration can process highly sensitive personal information. Do not launch these until consent wording, lawful purpose, vendor data handling, retention/deletion, access controls and applicable Nigerian regulatory obligations have been reviewed. Minimize request/response retention and never put identity data in application logs or analytics.

## Minimum database concepts

Use the existing PostgreSQL database and migration runner. The implementation is expected to add customer accounts, customer sessions, email verification/password-reset tokens, wallet accounts, append-only wallet ledger entries, Paystack funding references, customer orders and service transaction records. Add appropriate unique constraints, foreign keys, status constraints and indexes.

A migration must be reviewed and applied through the existing controlled migration process. Do not run a production migration automatically and do not alter or reset existing production data.

## Security and operational requirements

- HTTPS only; secure cookies in production.
- Strict input validation, output minimization, rate limiting and CSRF protection for cookie-authenticated mutations.
- Never log passwords, session tokens, Paystack secrets, SMEAPI credentials, full payment payloads or sensitive NIN/BVN values.
- NIN/BVN verification must be handled only after reviewing the provider's data handling, consent, retention and access requirements. Avoid storing identity numbers or verification payloads unless strictly necessary and legally approved.
- Add transaction reconciliation and an auditable support trail.
- Do not expose API keys or payment-provider credentials in browser code.
- Keep the existing public enquiry flow working throughout.

## Delivery sequence

1. Inspect and confirm the current production API/database configuration and migration state; do not change production.
2. Implement and test customer registration, email verification, sign-in, session management and password recovery.
3. Implement wallet accounts, ledger, Paystack test-mode funding and webhook idempotency.
4. Implement customer wallet view and transaction history.
5. Implement Unique Store checkout only for eligible products, initially in test mode.
6. Integrate Unique Services after SMEAPI's complete API documentation and sample payloads are supplied.
7. Run type checks, automated tests, security review and staging verification.
8. Prepare a reviewed pull request and production release checklist. Production migrations, live Paystack activation and deployment require separate readiness confirmation.

## Required integration inputs

- Confirmed SMEAPI API base URL, authentication method, request/response examples and service identifiers for each service.
- Paystack test-mode keys configured privately in Render environment settings; never send keys in chat or commit them to Git.
- Confirmed email sender/provider configuration for customer verification and password recovery.
- Confirmation of the active Render API hostname and PostgreSQL migration state before staging rollout.

## Acceptance criteria

- Public catalogue and public enquiry continue working without login.
- A customer can register with email/password, verify the address, sign in and sign out.
- A customer can securely fund the wallet through Paystack test mode.
- Duplicate webhook delivery never duplicates wallet credit.
- A customer cannot spend more than the available wallet balance, including with concurrent requests.
- A wallet balance is shared between eligible Store checkout and Unique Services.
- Customer A cannot read Customer B's wallet, orders, services or account.
- Provider credentials are never sent to the browser.
- SMEAPI failures and ambiguous responses do not cause an untracked permanent customer debit.
- No paid hosting upgrade or production migration occurs without explicit approval.


## Implementation progress

### Phase 1 database schema (development branch only)

Migration `command-centre/api/migrations/0045_customer_accounts_wallet.sql` adds:
- Isolated public customer accounts, independent of staff `platform_users` and Command Centre roles.
- Hashed customer session tokens and single-use email verification/password-reset token records.
- One NGN customer wallet per customer, with balances stored as integer kobo.
- Append-only wallet ledger entries with customer-scoped idempotency and unique references.
- Paystack funding-attempt records that require a verified successful transaction and a linked wallet credit.
- Database constraints and indexes for ownership, status, positive amounts, non-negative balances and token-hash sizes.

This is schema work only. No customer registration routes, password hashing/session middleware, email sender, Paystack integration, migration execution, production database changes or deployment have been performed. The migration has not been applied to any database. The next development task is to implement and test the customer account repository and authentication routes against a disposable local/test PostgreSQL database, then add wallet transaction services with row locking and atomic ledger writes.

### Phase 2 customer account API (development branch only)

Added `command-centre/api/src/customers/account-routes.ts` and wired it into the existing API under the separate `/customer` namespace:
- Email/password registration with normalized email addresses and scrypt password hashes.
- A single customer wallet row is created with each new customer account.
- Single-use, hashed email-verification tokens with a 30-minute expiry.
- Customer sign-in with opaque random session tokens; only SHA-256 token hashes are stored.
- Secure, HttpOnly, Secure, SameSite=None host-only session cookies for the cross-origin corporate website/API setup.
- Customer session lookup and sign-out/revocation.
- Password-reset request and confirmation, including revocation of existing sessions after a password change.
- Per-IP rate limits on registration, verification, sign-in and password-reset actions.
- Strict Origin validation for unsafe customer API requests; credentialed CORS is limited to https://arftech.com.ng.
- Customer identity routes are mounted before and separately from staff OIDC/session middleware. They do not create staff users, roles or privileges.

Configuration required before customer email flows can operate:
- `RESEND_API_KEY`
- `EMAIL_FROM`
- Optional `CUSTOMER_ACCOUNT_BASE_URL` (defaults to https://arftech.com.ng)
- Existing `DATABASE_URL`, with migration 0045 applied only to a disposable/test database for initial verification.

Phase 2 is API scaffolding, not a launch-ready customer experience. The public website still needs the registration/sign-in/verification/password-reset pages and must call the API with credentials enabled. The email links currently target the website landing paths; those pages and end-to-end browser flow have not yet been implemented. GitHub Actions type-check, automated tests and build passed. The migration workflow also applied all 46 migrations to an ephemeral PostgreSQL 16 test database, verified that a repeat run was a no-op, checked the expected customer tables, and passed the existing migration/repository/security integration checks. This is CI-only validation: no persistent staging or production database was connected and no production migration was executed. Before staging, review CORS/cookie behaviour on the real API hostname, email delivery, password-reset enumeration/rate limits, and customer session lifecycle. No production or hosting configuration was changed.

### Phase 3 customer website access screens

Added to the existing static ARFTECH website on this feature branch:
- `customer-account.html`, `customer-account.css`, and `customer-account.js`.
- Sign-in and customer registration forms, password-reset request and confirmation, and email-verification token handling.
- The page calls the existing Command Centre API at the same API origin already configured by the Unique Store page, using credentialed requests for the separate customer session cookie.
- Added a My Account link to the Unique Store navigation. Public browsing and enquiry forms remain available without authentication.
- Updated account email links to return to `customer-account.html` with the appropriate one-time token and action.

This is a first customer-facing access screen, not the wallet dashboard. The API's email routes require the existing private Resend configuration (`RESEND_API_KEY` and `EMAIL_FROM`); no secrets were added. Important browser-session caveat: the current API hostname is onrender.com while the customer website is arftech.com.ng. Those are cross-site origins, and browser third-party-cookie restrictions may prevent the API session cookie from being stored or sent reliably. Before enabling sign-in for customers, configure and verify a same-site API hostname such as api.arftech.com.ng on the existing Render service (with DNS/TLS and the matching CORS allow-origin), or use another reviewed first-party session architecture. Do not weaken cookie security or move session tokens into localStorage as a workaround. Before release, test email delivery and token links end-to-end, and review accessibility/mobile layouts. Wallet balance, funding, history and purchase screens remain pending. No production deployment or live payment changes were made.
