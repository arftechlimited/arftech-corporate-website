# ARFTECH Platform API

Node.js 20+ / Express API foundation for ARFTECH's corporate enquiry workflow.

## Local development

1. Copy `.env.example` to `.env`.
2. Run `npm install`.
3. Run `npm run dev`.

The health endpoint is `GET /api/v1/health`. The enquiry endpoint is `POST /api/v1/enquiries`.

## Enquiry endpoint

The API validates the submitted contact name, email, optional phone, category, subject, message, and explicit consent. It limits submissions to five per IP per 15 minutes. With no `DATABASE_URL`, it returns HTTP 503 and does not retain submitted data. With a configured PostgreSQL database, it writes the contact and enquiry in one transaction.

Example request:

```json
{
  "fullName": "Ada Example",
  "email": "ada@example.com",
  "category": "services",
  "subject": "Website development",
  "message": "I would like to discuss a new business website.",
  "consentToContact": true
}
```

## Database

See `database/README.md` and `database/001_initial_enquiries.sql`. No database is provisioned by this repository. Configure `DATABASE_URL` only after selecting and approving a provider and applying the reviewed migration to a non-production database.

## Security guardrails

- Keep secrets in the hosting provider's environment settings, never in Git.
- Configure exact trusted browser origins in `CORS_ORIGINS`.
- Use HTTPS and verified database TLS in production.
- Do not collect BVN, NIN, identity documents, passwords, or payment-card data through this enquiry workflow.
- Add staff authentication, role-based authorization, audit logging, privacy/retention controls, and integration tests before an admin dashboard or production customer-data handling.
- Do not connect the public website form until the privacy notice and production deployment have been reviewed.

## Commands

- `npm run typecheck`
- `npm test`
- `npm run build`
