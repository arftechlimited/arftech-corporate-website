# ARFTECH Unique Store inventory and reservation design

**Status:** design proposal only — not implemented or approved for production  
**Scope:** prevent overselling when customers pay with the ARFTECH Wallet  
**Related work:** platform API draft PR #7 and storefront draft PR #30

## 1. Current verified state

The Command Centre catalogue migration `0026_product_catalog.sql` defines `catalogue_products.availability` as one of `in_stock`, `limited`, `out_of_stock`, or `on_request`. It does not define a stock quantity, reserved quantity, inventory movement ledger, or reservation table. The catalogue editor submits the availability label only.

The Store checkout draft therefore permits only `in_stock`. `limited`, `out_of_stock`, and `on_request` remain enquiry-only. Even `in_stock` is currently a manually maintained label, not proof of a quantity available at checkout.

## 2. Required business behaviour

- Authorised ARFTECH staff record a physical stock count and adjust stock with a reason.
- A customer can purchase only when sufficient available quantity exists.
- Concurrent checkouts cannot reserve the same units.
- Every stock adjustment, reservation, release, expiry, and fulfilment is auditable.
- A customer retry must not create a second reservation or wallet debit.
- A failed wallet debit must release the reservation.
- A successful wallet debit must never have its stock reservation silently expire.
- Customers see truthful states: available, low stock, sold out, or enquire.
- No inventory quantity is inferred from the current availability label.

## 3. Architecture decision required

The critical constraint is that the checkout API and Command Centre catalogue are separate services. A reservation stored only in the Command Centre database and a wallet debit stored in the customer-platform database cannot be committed in one ordinary PostgreSQL transaction.

**Preferred direction:** keep the authoritative sellable quantity and reservation records in the same database transaction boundary as the customer order and wallet debit. This permits one atomic checkout transaction: lock inventory rows, verify quantity, decrement available stock (or increment reserved stock), create order/items, and post the wallet debit together. The Command Centre remains the product-content and publishing system, while staff inventory actions are securely routed to the platform's inventory administration API.

Before implementation, confirm that the platform database is the intended source of truth for orders and wallet ledger, that staff identities can be securely authorised for inventory administration, and how physical stock adjustments will be reconciled. Do not maintain independently editable stock counts in both databases.

**Alternative:** if inventory must live in the Command Centre database, implement a durable reservation saga with idempotent reserve/commit/release operations, a transactional outbox, retries, reconciliation, and a non-expiring committed state. This is more complex and must not be approximated with a simple HTTP call followed by a wallet debit.

## 4. Proposed data model (logical, not migration SQL)

### Inventory balance
One row per catalogue product and organisation:
- `product_id` (catalogue UUID, unique within organisation)
- `organisation_id`
- `on_hand_quantity` (non-negative integer)
- `reserved_quantity` (non-negative integer, never greater than on-hand)
- `version` (monotonic optimistic-concurrency version)
- `updated_by`, `updated_at`

Available quantity is `on_hand_quantity - reserved_quantity`. Quantities are whole units for the initial release. Do not add fractional quantities unless product categories require them.

### Inventory movements
Append-only audit ledger:
- product and organisation IDs
- movement type: opening balance, receipt, adjustment, reservation, release, fulfilment, return, damage/write-off
- signed quantity delta and resulting balance
- reason/reference, actor, timestamp
- associated order/reservation ID when applicable

Corrections are new compensating movements; never rewrite history.

### Reservations
- unique reservation ID and idempotency key
- customer ID and order reference
- status: held, committed, released, expired
- expiry timestamp for held reservations only
- reservation lines: product ID and positive quantity
- created/updated timestamps

Enforce unique idempotency keys and valid status transitions in the database/service layer.

## 5. Atomic checkout flow

Within the same PostgreSQL transaction as the wallet debit and order creation:

1. Validate customer identity, product publication/payment eligibility, currency, price, quantity, and idempotency key.
2. Lock the required inventory rows in stable product-ID order (`SELECT ... FOR UPDATE`) to avoid deadlocks.
3. Confirm every requested quantity is available.
4. If any item is unavailable, roll back with no order, reservation, or debit.
5. Create the order and order lines using server-sourced catalogue prices.
6. Record inventory reservation/fulfilment movements and update balances.
7. Insert the posted wallet debit.
8. Commit all changes together.

The first implementation is single-product checkout, but the locking algorithm should safely handle multiple products and deterministic ordering.

**Decision to confirm:** if a wallet debit immediately represents a paid order, inventory can be deducted from on-hand in the same transaction and the movement marked as sale/fulfilment. If fulfilment happens later, reserve quantity at checkout and convert the reservation to fulfilled only when fulfilment is confirmed. This choice affects cancellation and returns.

## 6. Failure, retry, cancellation

- A repeated idempotency key returns the original order/result and never debits again.
- Insufficient stock returns a conflict with the unavailable product(s); no wallet debit occurs.
- Insufficient wallet balance rolls back the entire transaction, including inventory changes.
- A database or connection failure rolls back all writes.
- Cancellation/refund must be a separately authorised, idempotent workflow that posts a compensating wallet credit and a stock return only when the goods are actually restockable.
- Damaged, consumed, or non-returnable items must not automatically increase sellable stock.
- Expiry applies only to temporary holds that have not been paid/committed. A paid order must not lose its stock because a background expiry job ran.

## 7. Staff controls

- Inventory permissions must be separate from customer access.
- Only explicitly authorised inventory roles may record opening balances, receipts, adjustments, and write-offs.
- Every adjustment requires a reason and is written to the movement ledger.
- Require confirmation for material negative adjustments and prevent negative available stock.
- Display on-hand, reserved, available, and low-stock threshold separately.
- Keep the public catalogue response minimal; never expose internal movement records or customer reservation details.

## 8. Product availability mapping

The current four-state availability label should become a derived presentation value once quantity tracking is active:
- `out_of_stock`: available quantity is zero
- `limited`: available quantity is positive but at/below a staff-configured low-stock threshold
- `in_stock`: available quantity is above that threshold
- `on_request`: product is not sold through immediate stock checkout

Until quantities exist, retain the current safe rule: only the manually confirmed `in_stock` state can proceed to wallet checkout; all other states are enquiry-only. This temporary rule does not guarantee the label is accurate.

## 9. Rollout and acceptance tests

Do not apply a migration to production as part of this design stage. First implement against a clean isolated test database with synthetic products, customers, and ledger entries.

Required tests:
- two concurrent attempts for the final unit: exactly one succeeds
- multi-line checkout with one unavailable item: no partial stock/order/debit writes
- insufficient wallet balance: no stock or ledger mutation
- duplicate idempotency key: one order and one debit
- retry after simulated connection failure: no duplicate debit
- cancellation/refund and restock: correct compensating entries
- damaged/non-restockable return: no increase to sellable quantity
- tenant isolation and staff permission enforcement
- audit ledger completeness and non-negative quantity invariants
- migration up/down or documented forward-only recovery procedure

## 10. Release gates

1. Confirm the inventory source-of-truth and immediate-sale versus reserve-until-fulfilment business rule.
2. Approve the data model and staff permissions.
3. Build schema and API on an isolated development database.
4. Add concurrency and transaction tests.
5. Integrate the Command Centre staff interface.
6. Complete end-to-end checkout tests using synthetic funds and test credentials.
7. Review backups, migration, rollback/recovery, and operational monitoring.
8. Obtain explicit production rollout approval.

**No production schema, stock quantities, wallet balances, or customer records are changed by this proposal.**
