# Store fulfilment integration

The Command Centre exposes a staff-only Store quotation workspace.

## Required runtime configuration

After release approval, configure the Command Centre API with `ARFTECH_PLATFORM_API_BASE_URL=https://api.arftech.com.ng` and a high-entropy `STORE_OPERATIONS_SECRET`. Configure the same secret on the platform API. Never expose this secret to browser code.

## Routes

- `GET /api/store-fulfilment/orders`: list pending, unexpired guest and authenticated customer orders.
- `POST /api/store-fulfilment/orders/:orderId/delivery-quote`: issue a server-side quotation for a guest or customer order.
- `GET /api/store-fulfilment/delivery-rates`: list configured Normal dispatch/destination LGA rates (super-admin/executive only).
- `POST /api/store-fulfilment/delivery-rates`: create or update a Normal dispatch/destination LGA rate in integer kobo (super-admin/executive only).
- `GET /api/internal/store/delivery-rates`: private active-rate feed for the Customer API; requires `x-arftech-store-operations-secret`.
- `GET/POST /api/store-fulfilment/collection-points`: view or register collection points (registration is super-admin/executive only).
- `PATCH /api/store-fulfilment/collection-points/:id/status`: approve, suspend, or reject a collection point (super-admin/executive only).
- `GET/POST /api/store-fulfilment/logistics-partners`: view or register logistics partners (registration is super-admin/executive only).
- `PATCH /api/store-fulfilment/logistics-partners/:id/status`: approve, suspend, or reject a logistics partner (super-admin/executive only).
- `GET/POST /api/store-fulfilment/delivery-agreements`: list or register negotiated bulk delivery agreements (super-admin/executive only).
- `PATCH /api/store-fulfilment/delivery-agreements/:id/status`: approve, suspend, or reject an agreement (super-admin/executive only).
- `POST /api/store-fulfilment/bulk-delivery-quote`: calculate a bulk quote against one exact approved agreement (staff only).
- `GET /internal/store/collection-points`: read-only operations-secret feed of approved, active collection points for the customer platform.
- `GET /internal/store/logistics-partners`: read-only operations-secret feed of approved, active logistics partners and their service coverage.

Both routes require an authenticated Command Centre staff role. The API proxies requests to the platform API using the operations secret.

## Normal delivery rate controls

Rates are stored in the Command Centre database and keyed by dispatch state, destination state, optional dispatch LGA, optional destination LGA, and the Normal service level. A missing exact route has no fallback price. Missing state pairs have no fallback price. ETA labels are published as verified only when supporting evidence is supplied. The internal rate feed returns active rates only and is protected by the same high-entropy operations secret used for Store fulfilment.

## Collection point and partner governance

New collection points start as `pending_approval` and remain inactive. New logistics partners start as `pending_review` and remain inactive. Only super administrators and executives can register or approve either record. Suspension or rejection immediately clears active status and approval metadata. No customer pickup or delivery-partner assignment is enabled merely by creating a record; approval is required first.

## Bulk and agreement delivery

Bulk agreements bind an agreement code to one customer reference, dispatch/destination state pair, service level, minimum/maximum quantity, per-unit fee, optional fixed fee, and validity dates. New agreements remain pending until approved by a super administrator or executive. Bulk quote lookup requires an exact match on all of those dimensions and current validity; no public or generic fallback price is returned. Amounts are calculated in integer NGN kobo. The quote endpoint is currently a staff-side calculator; it does not itself accept a customer quote, create a customer order, or authorize payment.

## Quotation controls

Delivery amounts are converted to integer kobo. A published delivery ETA requires supporting evidence. The customer must separately accept the quote before Paystack or Wallet payment is available. This workspace does not initiate payments or alter Wallet balances.

## Release safety

Do not enable production checkout, apply database migrations, or submit live quotations until dependent platform changes, the complete migration chain, and isolated end-to-end tests have passed.
