# Store fulfilment integration

The Command Centre exposes a staff-only Store quotation workspace.

## Required runtime configuration

After release approval, configure the Command Centre API with `ARFTECH_PLATFORM_API_BASE_URL=https://api.arftech.com.ng` and a high-entropy `STORE_OPERATIONS_SECRET`. Configure the same secret on the platform API. Never expose this secret to browser code.

## Routes

- `GET /api/store-fulfilment/orders`: list pending, unexpired guest and authenticated customer orders.
- `POST /api/store-fulfilment/orders/:orderId/delivery-quote`: issue a server-side quotation for a guest or customer order.

Both routes require an authenticated Command Centre staff role. The API proxies requests to the platform API using the operations secret.

## Quotation controls

Delivery amounts are converted to integer kobo. A published delivery ETA requires supporting evidence. The customer must separately accept the quote before Paystack or Wallet payment is available. This workspace does not initiate payments or alter Wallet balances.

## Release safety

Do not enable production checkout, apply database migrations, or submit live quotations until dependent platform changes, the complete migration chain, and isolated end-to-end tests have passed.
