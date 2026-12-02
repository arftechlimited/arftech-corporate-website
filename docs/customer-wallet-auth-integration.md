# ARFTECH customer wallet authentication and checkout integration

Status: architecture correction and verification gate. Wallet checkout remains disabled.

## Confirmed deployed customer API contract

- The ARFTECH customer dashboard and the deployed ARFTECH Platform API both use Neon Auth.
- The API verifies bearer JWTs with the configured Neon Auth JWKS, requires the configured issuer and EdDSA, and derives the customer ID only from the verified JWT `sub`.
- Customer data is stored in PostgreSQL and keyed to the Neon Auth user ID. The API uses `DATABASE_URL` and the `neon_auth."user"` table.
- There is no need for a Neon-to-Firebase identity bridge for this deployed customer API. Do not introduce Firebase UID linking or custom-token exchange into this integration.
- Never trust a customer ID, product price, wallet balance, or ownership claim supplied by the browser.

## Current wallet and Store capabilities

- `GET /api/customer/wallet` returns a balance derived from posted ledger entries, recent transactions, and the customer's assigned bank-transfer account.
- `POST /api/customer/wallet` requests a Paystack Dedicated Virtual Account after customer consent and profile checks.
- The Paystack webhook verifies its signature and credits a valid DVA funding event idempotently using the provider reference.
- The API currently has no wallet debit or Store checkout route. `POST /api/customer/store-checkout` is not implemented and returns 404.
- The current API migration set contains the wallet ledger, customer profiles, and wallet-account mapping. It does not yet define the Store catalogue, inventory, checkout/order settlement, or wallet-spend authorization schema.
- The Storefront must therefore continue to allow public product browsing and enquiries while keeping wallet payment controls disabled.

## Correct implementation direction

1. Keep the Store checkout feature gate disabled.
2. Establish the authoritative product catalogue and inventory source used by ARFTECH staff. Only the user and authorized ARFTECH staff may create, edit, approve, and publish products. Customers must never be able to publish products or set authoritative prices/stock.
3. Implement Store and order persistence in PostgreSQL for the deployed ARFTECH Platform API. Do not copy the old Firestore/Firebase architecture into this service.
4. Implement a server-side order preparation step that validates published product IDs, current prices, stock availability, quantity limits, and customer delivery details. Creating an unpaid order must not deduct stock.
5. Implement a separately authorized wallet-payment operation. In one PostgreSQL transaction, lock the customer's ledger/balance and relevant stock rows, revalidate funds and stock, write the wallet debit, mark the order paid, decrement inventory, write inventory/accounting movements, and persist the idempotency result.
6. Make duplicate requests safe: one idempotency key must never create a second debit or stock deduction. Failed or cancelled payments must not deduct stock.
7. Add a transaction PIN and any required step-up/biometric confirmation policy before enabling spending. Store only secure verifiers or provider-backed assertions; never store raw PINs or biometric data.
8. Integrate the Storefront with the documented Neon-authenticated API contract only after the backend routes and tests exist.

## Required tests before enabling checkout

- Valid Neon JWT is accepted; missing, invalid, expired, or wrong-issuer tokens are rejected.
- Customer A cannot read or spend Customer B's wallet or access another customer's orders.
- Product approval/publication and price/stock authority are server-enforced.
- Unpublished, unapproved, unavailable, or insufficient-stock products cannot be purchased.
- Insufficient wallet funds cause no debit, order payment, or inventory movement.
- Concurrent checkout cannot overspend a wallet or sell more stock than available.
- Repeated idempotency keys cannot double-debit or double-deduct stock.
- Transaction authorization failures cannot charge the wallet.
- Transaction rollback leaves the ledger, order, stock, and movement records consistent.
- End-to-end tests cover DVA funding, wallet balance refresh, Store checkout, and order history.

## Release gate

Do not set `STORE_WALLET_CHECKOUT_ENABLED` to `true` until the PostgreSQL-backed checkout and debit APIs, authorization controls, catalogue ownership rules, inventory atomicity, idempotency, and end-to-end tests are implemented and independently reviewed. No live database migration, production payment activation, or deployment is authorized by this document.
