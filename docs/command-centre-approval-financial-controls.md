# Approval financial controls

The Command Centre supports an optional tenant-scoped financial ceiling for each approval category and currency.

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
- This release implements a single ceiling per approval category and currency, not multi-band delegated authority, FX conversion, payment execution, or automatic escalation.
- Do not apply production migrations until the production database, backup and migration approvals are in place.
