# ID Finder signed tariff publisher contract

Status: implementation contract only. This document does not enable customer sales, modify production records, create signing keys, or publish a live tariff feed.

## Isolation boundary

- Keep this feed separate from `GET /internal/service-pricing` and from airtime/data pricing.
- Mount only at `/api/internal/idfinder-pricing` behind a dedicated internal authentication secret (for example, `IDFINDER_PRICING_SYNC_SECRET`) and a dedicated HS256 signing secret shared with the Platform verifier.
- Never reuse `SERVICE_PRICING_SYNC_SECRET`, the generic service-pricing serializer, or the generic category-markup calculation.
- Missing database, authentication secret, signing key, or valid approved rows must fail closed with a non-200 response. Never emit an empty-but-successful snapshot.

## Operation identity

The publisher may emit only an exact allowlisted operation code whose supplier mapping has been explicitly verified. Initial codes:

- `NIN_VERIFICATION` — only after its exact provider operation and tariff are evidenced.
- `BVN_VERIFICATION` — only after its exact provider operation and tariff are evidenced.

Do not infer mappings for PHONE, BVN + PHONE, BVN CARD, PERSONALIZATION, IPE, VALIDATION, DELINK, or any NIN modification option. Do not map ID Finder operations onto Arewa Smart printing options.

## Approval and evidence gate

Each emitted operation must have all of:
1. Exact operation code and display label.
2. Provider identity and documented provider operation mapping/version.
3. Supplier cost in integer kobo and currency `NGN`.
4. Explicit 20% markup policy approval, with approver and approval timestamp.
5. Provider readiness verification with evidence reference/hash and verifier.
6. An approved price version linked to the exact operation.
7. Active publication eligibility explicitly set for that operation.

Any missing, stale, contradictory, or unverified field excludes that operation. A generic category approval or broad NIN/BVN category row is not sufficient evidence for all 14 tariff labels.

Customer price must be computed as `Math.ceil(supplierCostKobo * 1.2)`; the publisher must reject a stored customer price that differs. Supplier and customer prices are integer kobo. Never use the generic feed's `Math.round` calculation.

## Signed snapshot

Use compact JWS with HS256. Sign the exact UTF-8 JSON payload bytes with the dedicated `IDFINDER_TARIFF_SIGNING_SECRET` (minimum 32 characters). The Platform verifier must use the same secret and verify the signature before parsing or trusting claims.

Required claims:
- `iss: "arftech-command-centre"`
- `aud: "arftech-platform-idfinder"`
- `schema: "arftech-idfinder-tariffs-v1"`
- `sequence`: monotonically increasing positive safe integer, allocated transactionally and never reused.
- `iat`, `exp`: Unix seconds; expiry no more than 24 hours after issue time.
- `snapshotId`: immutable UUID.
- `tariffs`: operation-code keyed rows containing `displayName`, `providerCode`, `providerMappingVersion`, `currency`, `supplierCostKobo`, `customerPriceKobo`, `markupPercent`, `priceVersion`, `approvedAt`, `approvalEvidenceHash`, `providerReadinessEvidenceHash`.

No customer identity data, credentials, secret values, raw provider documents, or personally identifying evidence may appear in the snapshot.

## Consumer and replay controls

- Verify the HS256 signature with the dedicated Platform-side `IDFINDER_TARIFF_SIGNING_SECRET`, then verify issuer, audience, schema, issue/expiry window, exact allowlisted operation codes, exact field types, and exact price formula.
- Persist the highest accepted sequence and snapshot hash in the platform ID Finder-specific store using an atomic compare-and-set transaction.
- Reject sequence less than or equal to the stored sequence. An identical already-accepted snapshot may be treated as idempotent only when both sequence and hash match; it must not refresh expiry or alter prices.
- Reject a different payload reusing a previously accepted sequence.
- Do not fall back to the generic service-pricing feed or cached prices after signature, expiry, sequence, or parsing failure. Return unavailable.
- Customer quote responses expose only operation, display label, currency, customer price, and snapshot/version metadata. Supplier cost and evidence remain internal.

## Required tests before integration

1. Dedicated auth rejects missing/wrong secret using constant-time comparison.
2. No signing key or database fails closed.
3. Unapproved, disabled, unverified, unmapped and unknown operations are excluded.
4. A missing approval/evidence field excludes the row.
5. Price calculation uses ceiling and rejects any mismatch.
6. Valid HS256 signature accepted by the Platform verifier; tampered payload, wrong key, wrong issuer/audience/schema rejected.
7. Expired, future-issued, overlong, malformed, and duplicate/replayed sequence rejected.
8. Concurrent publication cannot allocate duplicate sequences.
9. No changes to the generic service-pricing feed contract or airtime/data pricing.
10. Platform quote integration accepts only a verified, unexpired snapshot and has no wallet/provider dispatch side effects.

## Rollout boundary

Development and CI only until schema provenance, database role grants/RLS, signing-key custody/rotation, and production migration review are complete. No production migration, secret, deployment, customer activation, wallet reservation, or provider dispatch is authorized by this contract.
