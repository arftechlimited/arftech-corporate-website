# ARFTECH Unique Store inventory and wallet checkout design

**Status:** architecture update — Option A confirmed; implementation not yet approved for production  
**Scope:** prevent overselling and ensure stock is deducted only when an ARFTECH wallet payment succeeds  
**Related work:** corporate website/storefront draft PR #30; deployed customer API repository `arftechlimited/arftech-platform`.

## 1. Verified system boundaries

**Architecture correction (3 December 2026):** the deployed ARFTECH customer dashboard API is `arftechlimited/arftech-platform`, deployed as the ARFTECH Platform API. It uses Neon Auth and PostgreSQL. The earlier Firestore/Firebase design notes below describe a separate legacy `Ahmxashehu/unique-one` codebase and must not be treated as the live ARFTECH customer wallet or Store backend.

The corporate website repository owns the Command Centre catalogue workflow and Storefront. The deployed customer API currently owns the customer wallet ledger and Paystack DVA funding, but does not yet implement Store checkout, wallet debit, Store order settlement, or numeric inventory. The Command Centre catalogue database is separate or at least not proven to be shared with the customer-wallet database. Do not assume a cross-database atomic transaction or duplicate database credentials.

The legacy Firestore backend has previously contained product quantities, inventory movements, checkout/payment idempotency, orders, wallets and ledger entries. Those details are historical reference only. Do not implement against them for the deployed ARFTECH customer API unless the owner explicitly selects that architecture again.

## 2. Confirmed business rule — Option A

The owner confirmed **immediate stock deduction after successful wallet payment**.

- Creating a pending order must not deduct sellable stock.
- The payment transaction must revalidate the product and available quantity.
- Only the transaction that successfully posts the wallet debit may decrement stock.
- The payment, stock decrement, inventory movement, order paid/confirmed state, seller credit, financial transaction/ledger entries, and payment idempotency result must commit together.
- If any validation fails, including insufficient wallet balance or insufficient stock, the entire transaction must roll back.
- Duplicate payment requests must return the original result and never debit or decrement stock twice.
- A paid order's stock must never be restored by unpaid-order cancellation or expiry jobs.

## 3. Existing implementation gap (verified)

The current backend has two separate steps:

1. `POST /api/store/checkout` creates pending orders and currently decrements `products.quantity` while writing a `checkout_reservation` movement.
2. `POST /api/store/pay` later validates pending orders and performs the wallet debit, seller credits, financial ledger writes, and paid/confirmed order updates in a different Firestore transaction.

This means stock is currently reduced before wallet payment succeeds. The separate transactions do not satisfy the confirmed Option A rule.

The current unpaid cancellation route and reservation-expiry script restore stock for pending orders. Once stock deduction is moved into the payment transaction, those restoration writes must be removed or they will over-credit inventory.

The corporate storefront draft PR #30 currently calls `/api/customer/store-checkout` with a direct product/quantity payload. The inspected backend instead exposes `/api/store/checkout` followed by `/api/store/pay`, with cart/order IDs and a transaction PIN. This API contract mismatch must be resolved before end-to-end checkout can work. Do not treat the storefront draft as payment-enabled until the API contract is aligned and tested.

The corporate website PR #7 is a Resend test-email change, not the wallet checkout API. Do not use it as the backend checkout dependency.

## 4. Required implementation approach

For the deployed ARFTECH customer experience, implement wallet/order settlement in `arftechlimited/arftech-platform` using PostgreSQL and Neon Auth. Keep the Command Centre catalogue as the staff-controlled product source. Before checkout implementation, define a secure server-to-server catalogue/stock contract or an explicitly approved shared-database ownership model. If the databases remain separate, use an idempotent reservation/saga with compensating actions; do not claim atomic cross-database settlement. The confirmed business rule remains: stock is deducted only after successful wallet payment.

### Pending order creation — `POST /api/store/checkout`

- Continue validating customer, cart, seller, business/branch, product publication, currency, price and requested quantity.
- Read stock to reject obviously unavailable quantities, but do not write `products.quantity` and do not create a checkout inventory movement.
- Create pending unpaid order documents and the checkout idempotency record atomically.
- A pending unpaid order is not a stock reservation and must not block other customers from buying the remaining stock.

### Wallet payment — `POST /api/store/pay`

Inside its existing Firestore transaction:

1. Read and validate the payment idempotency record.
2. Read every order and its order items; verify ownership, pending/unpaid state, amount, seller, product, and branch relationships.
3. Read all affected product documents and customer/seller wallet documents before any writes.
4. Aggregate requested quantities per product and validate current sellable quantity for every product.
5. Recalculate and verify the exact payable amount from trusted product/order data; do not trust client-supplied totals.
6. Validate wallet statuses and sufficient customer balance.
7. Only after all reads and checks pass, write all changes: decrement product quantities; create one deterministic inventory movement per product/payment; post customer debit and seller credits; create financial transactions and ledger entries; mark orders paid/confirmed; create the payment idempotency result and audit event.
8. Commit once. Any error must leave stock, wallet balances, orders and ledgers unchanged.

Sort product IDs and other document references deterministically when building read/write sets. Respect Firestore's requirement that all transaction reads occur before writes. Keep a strict upper bound on order count, product count, and transaction writes to stay within Firestore limits.

### Cancellation and expiry

- Unpaid pending orders may be cancelled or expired without changing stock because no stock was deducted at order creation.
- Remove stock-restoration writes and inventory release movements from unpaid cancellation and expiry.
- Paid orders cannot use the unpaid cancellation/expiry path. Refunds and returns remain separate authorised, idempotent workflows.
- Returned items enter quarantine; only an authorised inspection may return resalable units to sellable stock. Damaged or non-resalable items must not increase sellable stock.

## 5. Inventory movement ledger

Continue using `inventory_movements` as an append-only audit ledger. The successful payment movement should identify:
- product ID and business/branch;
- movement type representing a completed sale/paid checkout (not a temporary reservation);
- quantity and signed delta;
- previous and resulting quantity;
- source module and stable source/payment reference;
- customer/payment actor, order ID, transaction ID and timestamp.

Use a deterministic movement document ID derived from the payment idempotency identity and product ID so a retry cannot create a second movement. Corrections must be compensating movements; never rewrite history.

Existing movement types and scripts must be reviewed for compatibility before changing the meaning of `checkout_reservation`.

## 6. Staff inventory controls

- Only authorised ARFTECH inventory roles may set opening stock, record receipts, adjustments and write-offs.
- Every adjustment requires a reason, actor and audit movement.
- Prevent negative quantities and validate tenant/business/branch ownership.
- Keep internal movement history and customer-specific order data private from public catalogue responses.
- Derive public availability from the authoritative stock quantity, with a staff-configured low-stock threshold; retain enquiry-only handling for products explicitly marked `on_request`.

## 7. Required tests

Run against an isolated Firestore emulator/test project with synthetic users, products and wallet funds:

- two concurrent payments for the final unit: exactly one payment succeeds;
- order creation alone does not change stock;
- insufficient wallet balance leaves stock and all financial records unchanged;
- insufficient stock leaves wallet balances, orders and ledgers unchanged;
- duplicate payment idempotency key creates one debit, one seller credit and one stock movement;
- same key with a different order/amount is rejected;
- a retry after a simulated transaction failure does not double-charge or double-deduct;
- unpaid cancellation and expiry do not change stock;
- paid orders are excluded from unpaid cancellation/expiry;
- resalable returns restore stock only after inspection;
- damaged/non-resalable returns never restore sellable stock;
- branch/tenant isolation and staff permission enforcement;
- Firestore transaction read/write limits are respected;
- inventory reconciliation confirms the product quantity matches the movement ledger.

## 8. Release gates

1. Implement only on a separate feature branch in `Ahmxashehu/unique-one`.
2. Add/update emulator tests and inventory reconciliation tests.
3. Align the corporate storefront API contract with the actual backend checkout/payment flow.
4. Review security, idempotency, transaction limits, cancellation and expiry paths.
5. Complete end-to-end tests with synthetic funds and test credentials.
6. Keep all draft PRs unmerged and all production services/databases untouched until explicit production rollout approval.

**No production stock, wallet balances, orders, customer records, or deployed services are changed by this architecture update.**
