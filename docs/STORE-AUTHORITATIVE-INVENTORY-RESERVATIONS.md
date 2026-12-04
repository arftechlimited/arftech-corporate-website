# ARFTECH Store authoritative inventory reservations

Status: draft Command Centre API implementation. This branch is not deployed and its migration has not been applied.

## Service contract

The Command Centre public catalogue router exposes a private service-to-service endpoint:

`POST /public/catalogue/reservations`

The request must include `Authorization: Bearer <STORE_INVENTORY_RESERVATION_TOKEN>`. The token must be a random secret of at least 32 bytes and must be configured only in the official Command Centre API and the official ARFTECH customer API. Never put it in browser code, public configuration, logs, or the customer website.

Request:

```json
{
  "action": "reserve",
  "orderId": "UUID-from-customer-platform",
  "items": [
    { "productId": "Command-Centre-catalogue-product-UUID", "quantity": 2 }
  ],
  "ttlSeconds": 900
}
```

Actions:
- `reserve`: lock each Command Centre catalogue product in deterministic product-ID order; calculate available stock as physical stock less unexpired reservations; create one reservation per order/product; return existing reservations idempotently only while they remain active.
- `consume`: atomically decrement Command Centre stock and mark all reservations consumed. A duplicate consume returns the consumed state without decrementing again.
- `release`: release active reservations without changing physical stock. A consumed reservation cannot be released.

The API rejects unpublished, unverified, unapproved, or payment-disabled products; duplicate product IDs; mismatched quantities on an existing order reservation; insufficient available stock; expired reservations; and unauthenticated requests.

## Staff stock updates

The existing staff stock-update route now locks the same catalogue product row used by reservation operations. It refuses a stock reduction below the sum of unexpired active reservations. This serializes staff adjustments against online reservation/consumption and prevents staff from removing stock already promised to a pending checkout.

## Database

Migration `0046_store_inventory_reservations.sql` adds reservation and event ledgers. It is intentionally not applied by this PR.

## Customer API integration requirements

The customer API must call this service from the server only:
1. Reserve the exact order item snapshot before initializing Paystack or accepting wallet payment.
2. Keep the reservation expiry aligned with the pending order/payment attempt.
3. On confirmed successful payment, call `consume` and then idempotently settle the customer-platform order.
4. On confirmed failed/cancelled/expired payment, call `release`.
5. If Command Centre consumption succeeds but customer-platform settlement fails, retry settlement with the same order ID; the Command Centre consume operation is idempotent.
6. Never trust stock quantities submitted by a browser or periodically overwrite the Command Centre stock from a customer API cache.

Because the two services use separate PostgreSQL databases, this is a retryable saga, not a distributed ACID transaction. The customer API must persist an outbox/reconciliation state so a temporary network failure cannot leave a paid order or inventory movement unresolved.

## Release gates

- Configure the same high-entropy `STORE_INVENTORY_RESERVATION_TOKEN` as a secret in both official Render services; do not share it with preview/test services.
- Apply migration 0046 only after backup and migration preflight.
- Complete the customer API integration and reconciliation worker.
- Run CI, concurrency tests (staff stock adjustment vs reservation), duplicate consume/release tests, and a controlled rehearsal before enabling customer checkout.
- No production migration, deployment, feature flag change, or real payment is authorized by this draft.
