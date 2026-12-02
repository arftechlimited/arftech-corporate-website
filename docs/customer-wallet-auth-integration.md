# ARFTECH customer wallet authentication integration

Status: design and verification gate only. Wallet checkout remains disabled.

## Confirmed current contract

- The ARFTECH customer dashboard uses Neon Auth at the configured branch Auth URL and obtains a bearer JWT with `auth.getJWTToken()`.
- The UniquePlatform wallet backend's `authenticate` middleware accepts Firebase ID tokens only. It calls Firebase Admin `verifyIdToken()`, then requires the decoded Firebase UID to exist in the `users` collection and rejects suspended or banned accounts.
- The wallet and Store payment records are keyed by Firebase UID. A Neon Auth `sub` is a different identity namespace and must never be treated as a Firebase UID.
- Email equality, browser-supplied UID, customer profile fields, or a decoded-but-unverified JWT are not sufficient to link accounts.

## Recommended staged integration

1. Keep public Store browsing and enquiries available. Keep wallet checkout disabled.
2. Add a dedicated Neon Auth verification middleware for the ARFTECH customer API. Verify signature using the Neon Auth JWKS, exact issuer, token expiry, and the expected audience when the token contains one. Use the configured issuer and JWKS URL as server-side environment variables; do not guess or derive production values from a client request.
3. Resolve the verified Neon `sub` through a server-owned identity-link record. Never accept a Firebase UID from the browser as the link target.
4. Create identity links only through an explicit account-link flow that proves control of both the active Neon session and the target Firebase account. Require fresh authentication for both sides, protect against link collisions, and make the operation auditable and idempotent. Do not auto-link by email.
5. After a link is established, issue a short-lived Firebase custom token for the linked Firebase UID from the trusted backend. The browser exchanges it using Firebase Auth and uses the resulting Firebase ID token with existing wallet routes.
6. Keep existing Firebase authorization, account-status checks, wallet PIN and biometric policy, and order/payment transaction logic authoritative. The identity bridge must not bypass them.

## Configuration required before implementation

- Confirm the exact Neon Auth issuer and JWKS URL from the Neon Auth branch's discovery/configuration, then set them as server-side Render environment variables for the platform API.
- Confirm the expected audience/resource contract for the JWT produced by the deployed Neon Auth client. Reject a mismatched audience; do not make audience validation optional merely to make a token pass.
- Confirm the Firebase web app configuration and authorized domains for the ARFTECH customer website, without placing service-account credentials or private keys in browser code.
- Confirm the production platform API deployment and the exact backend repository/branch receiving changes. The customer dashboard currently points at a separately named Render API host; this document does not assume it is the same deployment as the UniquePlatform repository.

## Required tests before enabling checkout

- Valid Neon JWT resolves only its own linked Firebase UID.
- Invalid signature, wrong issuer, wrong audience, expired token, missing subject, and unknown identity link are rejected.
- A Neon identity cannot link to a Firebase account already linked to another Neon identity.
- Link creation requires proof of both sessions and cannot be invoked with a caller-selected Firebase UID.
- Suspended/banned Firebase accounts remain blocked after exchange.
- Firebase custom token exchange yields a normal Firebase ID token accepted by the existing backend middleware.
- Unlinked customers cannot call wallet or checkout operations.
- PIN and biometric confirmation, shipping-address selection, checkout idempotency, inventory atomicity, and end-to-end payment tests pass.

## Release gate

Do not set `STORE_WALLET_CHECKOUT_ENABLED` to `true` until the identity bridge is implemented and independently reviewed, the customer two-step checkout flow matches the backend API, and all required emulator/integration tests pass. No live funding or production payment activation is authorized by this document.
