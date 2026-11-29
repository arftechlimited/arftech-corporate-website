# ARFTECH Platform API

This is the first backend foundation for ARFTECH's customer and platform services. It is deliberately isolated from the live GitHub Pages website: the corporate website remains unchanged while the API is developed and tested separately.

## Current scope

- Express + TypeScript API service
- Helmet security headers
- Explicit CORS allow-list
- JSON request-size limit
- Versioned health endpoint: `GET /api/v1/health`
- Consistent JSON 404 and error responses
- Graceful shutdown for deployment environments
- Initial PostgreSQL data model for contacts, organisations, enquiries, project requests, and project activity (design only)

The health endpoint reports API process status only. It does **not** claim that a database, payment provider, or other external dependency is connected.

## Run locally

Requires Node.js 20 or newer.

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Check the service:

```bash
curl http://localhost:4000/api/v1/health
```

Build and type-check:

```bash
npm run typecheck
npm run build
npm start
```

## Environment

- `PORT`: HTTP port (default `4000`)
- `NODE_ENV`: runtime environment
- `CORS_ORIGINS`: comma-separated browser origins allowed to call the API

Keep real secrets in the hosting provider's environment settings. Never commit `.env` files, credentials, payment keys, database URLs, or private tokens.

## Next engineering increments

1. Confirm the proposed data fields and enquiry/project status flows.
2. Select and provision a managed PostgreSQL database only after recurring cost approval.
3. Add versioned migrations, request validation, automated tests, rate limits, authentication, role-based access control, and audit logging.
4. Connect the corporate contact form to a validated enquiry endpoint.
5. Deploy the API as a separate Render web service after cost and environment settings are reviewed.

## Architecture guardrails

- Keep the public corporate website and platform API independently deployable.
- Do not store card data or implement payment processing in this initial API.
- Do not collect BVN, NIN, passwords, or other sensitive identity data until a lawful purpose, security controls, and operational process are approved.
- Never report a successful write or payment until the relevant provider confirms it.
- The SQL under `backend/database/` is a reviewed design draft, not a production migration. No database has been provisioned.
