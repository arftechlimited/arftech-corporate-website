# Approval financial controls

The Command Centre supports tenant-scoped financial authority bands for each approval category and currency. Existing single-ceiling policies remain supported; a tiered policy replaces the single-ceiling configuration for its currency.

## Policy payload

The super-administrator endpoint `PUT /api/approvals/policies` accepts an optional `financialLimit` alongside the existing category authority policy:

```json
{
  "approvalType": "purchase",
  "approverRoles": ["finance", "executive"],
  "escalationHours": 24,
  "active": true,
  "financialLimit": {
    "currency": "NGN",
    "maxAmount": "5000000.00",
    "requiredRoles": ["finance", "executive"]
  }
}
```

Amounts must be decimal strings with exactly two fractional digits. JSON numbers and floating-point values are rejected. The ceiling is scoped to organisation, approval category and ISO-style three-letter currency code.

## Tiered delegated authority

The super-administrator endpoint also accepts `financialTiers` instead of `financialLimit`. Define up to eight strictly increasing ceilings. The first ceiling at or above the request amount determines the required role set; an amount above the highest ceiling is rejected.

```json
{
  "approvalType": "purchase",
  "approverRoles": ["finance", "executive", "super_admin"],
  "escalationHours": 24,
  "active": true,
  "financialTiers": {
    "currency": "NGN",
    "tiers": [
      { "maxAmount": "100000.00", "requiredRoles": ["finance"] },
      { "maxAmount": "1000000.00", "requiredRoles": ["finance", "executive"] },
      { "maxAmount": "5000000.00", "requiredRoles": ["executive", "super_admin"] }
    ]
  }
}
```

Every role named in a tier must also be present in the policy's `approverRoles` list. The policy editor accepts one line per band in `ceiling:role,role` format. One currency is configured per tiered category policy in this release.

## Financial approval request

When a category has a configured financial ceiling, a request must include both `amount` and `currency`:

```json
{
  "approvalType": "purchase",
  "resourceType": "purchase_request",
  "resourceId": "PR-2026-001",
  "summary": "Network equipment procurement",
  "amount": "1250000.00",
  "currency": "NGN"
}
```

The API rejects missing amount/currency, an unconfigured currency, or an amount above the configured ceiling before creating the approval. Decisions re-check the stored amount and currency against the current policy and require one of the configured financial authority roles, in addition to the active approval stage authority.

## Control boundaries

- Amounts are stored as PostgreSQL `numeric(20,2)`; application comparisons use integer minor units via `BigInt`, never JavaScript floating point.
- Requests retain their submitted amount/currency snapshot.
- Policies are organisation-scoped and audited through the existing approval-policy audit event.
- Tiered authority enforces the maximum ceiling at submission and the matching tier's role set at decision time. Legacy single-ceiling policies migrate into a one-band tier and remain compatible.
- Multi-currency tier sets, FX conversion, payment execution and automatic escalation are not included.
- Do not apply production migrations until the production database, backup and migration approvals are in place.
