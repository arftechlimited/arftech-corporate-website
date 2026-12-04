# Command Centre inventory assertion bridge

## Trust boundary

The Command Centre browser calls same-origin `/api/internal/inventory/*` routes. The existing cookie-session middleware resolves the active user and trusted roles from PostgreSQL; unsafe requests must pass the session-bound `X-CSRF-Token` check. The bridge independently requires `super_admin` and a resolved organisation ID.

The Command Centre server signs a new RS256 assertion for each upstream request. It contains the trusted session subject, the server-resolved `super_admin` role, organisation ID, exact inventory API audience, issuer, issued-at, expiry (60 seconds) and random UUID `jti`. The private key never leaves the Command Centre server. The browser never receives the assertion or a service credential.

The public JWKS is served at:

`https://<command-centre-host>/.well-known/arftech-inventory-jwks.json`

Only the public RSA JWK is published. The inventory API verifies the signature, issuer, audience, role, expiry and unique assertion ID; its PostgreSQL replay ledger rejects reuse.

## Server-only configuration

Configure all five variables together on the Command Centre API service:

- `INVENTORY_ASSERTION_ISSUER`: a stable HTTPS issuer identifier, for example `https://command.arftech.com.ng/identity/inventory`
- `INVENTORY_ASSERTION_AUDIENCE`: exact API audience, for example `arftech-inventory-api`
- `INVENTORY_ASSERTION_KEY_ID`: non-secret key identifier, unique for the active key
- `INVENTORY_ASSERTION_PRIVATE_KEY`: RSA PKCS#8 private key PEM, stored only as a Render secret; multiline PEM or escaped newlines are supported
- `INVENTORY_API_BASE_URL`: HTTPS base URL of the ARFTECH customer platform API

The API service must be configured separately with matching `INVENTORY_STAFF_OIDC_ISSUER`, `INVENTORY_STAFF_OIDC_AUDIENCE`, and `INVENTORY_STAFF_OIDC_JWKS_URL`. The JWKS URL must point to the public endpoint above. Keep `STORE_INVENTORY_MANAGEMENT_ENABLED=false` until the API replay-ledger migration is reviewed and applied in a controlled non-production environment.

Generate a dedicated RSA key of at least 2048 bits outside source control. Never paste private key material into GitHub, code, issue comments, logs or browser settings. Do not reuse OIDC client secrets, customer-auth keys or catalogue-sync tokens.

## Routes

- `GET /.well-known/arftech-inventory-jwks.json`: public signing-key discovery; returns public key material only.
- `POST /api/internal/inventory/adjustments`: super-admin session + CSRF; forwards only product ID, quantity delta, reference and reason. Browser-supplied actor IDs are discarded.
- `GET /api/internal/inventory/:productId/movements?limit=50`: super-admin session; validates UUID before forwarding.
- `GET /api/internal/inventory/reconciliation`: super-admin session; read-only reconciliation.

The BFF uses HTTPS, refuses redirects, applies an eight-second upstream timeout and returns sanitized error codes. It does not log assertions or upstream credentials.

## Key rotation and activation

This first bridge release publishes one active key. For rotation, deploy a version that publishes both old and new public keys, configure the API to trust the overlapping JWKS set, switch the signer to the new key ID, wait beyond the maximum assertion lifetime and JWKS cache window, then retire the old key. Do not rotate by replacing the key in place under the same `kid`.

The bridge remains dormant until all five server-only settings are present. This code change does not create Render environment variables, deploy either service, apply a database migration, enable inventory operations or alter stock. Before activation, test the complete signed assertion round-trip in a staging environment and verify CSRF, role denial, issuer/audience mismatch, replay rejection, key rotation and upstream failure behavior.
