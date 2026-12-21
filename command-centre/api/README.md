# ARFTECH Command Centre API

Private API foundation for the separate Command Centre application.

## Current state

This is a development foundation only. It is not connected to a selected identity provider or database and must not be deployed as a production admin system. There is deliberately no public registration, password login, demo administrator or seeded user.

## Production readiness endpoint

- `GET /api/admin/production-readiness` is restricted to `super_admin` and `executive` roles.
- The endpoint combines a secret-safe structural environment preflight with a live PostgreSQL readiness check when a database adapter is configured.
- Responses use `Cache-Control: no-store` and never include environment values, credential material, database URLs or provider endpoints.
- A structurally complete configuration is not proof of successful OIDC discovery, provider authentication, email delivery, DNS verification, migration completion or production launch approval.
- The endpoint does not provision infrastructure, run migrations or send messages. See `docs/command-centre-production-readiness.md` for the controlled activation sequence.

## Identity verification foundation

A provider-neutral OIDC JWT verifier is implemented using remote JWKS and strict issuer, audience, expiry, issued-at and algorithm checks. It accepts only HTTPS issuer and JWKS endpoints and supports RS256 and ES256.

Configure all three variables together to enable token verification:

- `OIDC_ISSUER`
- `OIDC_AUDIENCE`
- `OIDC_JWKS_URL`

See `.env.example`. If all are blank, protected endpoints remain disabled with `503 identity_provider_not_configured`. If only some are set, the API refuses to start.

The verifier maps signed custom claims `roles`, `division_ids`, `project_ids` and `organisation_id` into the platform principal. These authorization claims must be provisioned only by trusted server-side identity administration. Do not let end users edit their own roles or scopes. Provider-specific integration, token revocation policy and MFA enforcement still need to be configured and tested before production.

## Executive overview contract

The executive overview endpoint is role-protected and validates its response against a strict schema. It exposes aggregate organisation and division metrics only. The endpoint deliberately returns `503 overview_data_source_not_configured` until a real organisation-scoped data provider is injected; it does not return fabricated dashboard numbers. Invalid or unavailable provider data fails closed without exposing internal errors.

The response contract includes active projects, at-risk projects, open and overdue tasks, open enquiries, pending approvals, and per-division aggregate counts. The API layer does not calculate or persist these figures until a reviewed database repository exists.

## Task management API

- `GET /api/tasks` lists tenant-scoped tasks and supports division and status filters.
- `POST /api/tasks` creates tasks with a division, optional project, priority, assignee and due date.
- `PATCH /api/tasks/:taskId` updates supported task fields; malformed IDs and empty updates are rejected.
- Creation and updates require an operational role; division leads cannot create tasks outside assigned divisions. Repository calls receive verified organisation, actor, division and project scope.
- Task routes fail closed until a tenant-aware repository is injected; no live records are generated or exposed.

## Approval and governance API

- `GET /api/approvals` lists the caller's authorised approval queue through an injected repository; optional status filtering is validated.
- `POST /api/approvals` submits a purchase, project or other resource approval request with a bounded summary and optional assignee.
- `POST /api/approvals/:approvalId/decision` records an approve/reject decision and requires a written reason.
- Decision endpoints are restricted to super administrators, executives and finance roles. Staff and other operational roles cannot decide approvals.
- Repository implementations must enforce organisation membership, assignee authority, separation of duties (requesters cannot approve their own requests), pending-only decisions, and persist the decision plus audit event atomically.
- A PostgreSQL repository implementation is available in `src/approvals/postgres-approval-repository.ts`. It verifies active organisation membership, checks assignee membership and approver role, locks pending records before decisions, prevents self-approval, and writes decision audit events in the same transaction.
- The repository requires a database adapter with real transaction support. No PostgreSQL driver, connection pool, database, or runtime injection is configured yet; the API routes therefore remain fail-closed. No approval records are fabricated.

## People, HR and leave management

- `GET /api/hr/staff` returns the tenant-scoped staff directory; division leads are restricted to their assigned divisions.
- `POST /api/hr/staff` creates an employment profile only for an existing active organisation member. It does not create login credentials or assign platform roles.
- `GET /api/hr/leave-requests` lists the caller's own requests and the requests visible to their authorised division/organisation scope.
- `POST /api/hr/leave-requests` submits a leave request and its approval item in one PostgreSQL transaction. Approval decisions made through the governance API synchronize the leave status through a database trigger.
- HR migration `migrations/0004_people_hr.sql` adds staff profiles and leave requests with tenant-aware foreign keys and indexes.
- The initial directory stores only employment essentials: employee code, division, job title, status, start/end dates and manager link. It deliberately excludes BVN, NIN, bank details, payroll and medical records.
- The PostgreSQL repository is `src/hr/postgres-hr-repository.ts`. Routes fail closed until a real database adapter and repository are configured. Identity onboarding, role provisioning, attendance capture, payroll and announcements are not yet enabled.

## Staff onboarding and offboarding

- `GET /api/hr/lifecycle-cases` lists authorised employee lifecycle cases with checklist tasks. Managers see cases within their organisation/division scope; ordinary staff see only their own cases.
- `POST /api/hr/lifecycle-cases` creates an onboarding or offboarding case for an existing staff profile.
- `POST /api/hr/lifecycle-cases/:caseId/tasks` adds a bounded checklist task, category, optional organisation member assignee and due date.
- `PATCH /api/hr/lifecycle-tasks/:taskId` updates task status. Managers can update cases in their scope; ordinary employees can update only tasks assigned to them.
- Checklist categories include administration, IT access coordination, equipment, handover, induction and compliance. Completing all tasks automatically completes the case.
- Migration `migrations/0006_staff_lifecycle.sql` creates tenant-scoped lifecycle cases and tasks. It does not store identity credentials, BVN/NIN, bank information, passwords or uploaded identity documents.
- Offboarding IT tasks are coordination records only. They do not revoke sessions or deactivate accounts; that requires a selected and configured identity provider and an independently verified access-revocation workflow.
- These endpoints remain unavailable until a tenant-aware HR repository and real database connection are configured.

## Attendance and internal communications

- `GET /api/hr/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD` returns attendance records visible to the caller's own profile and authorised division/organisation scope.
- `POST /api/hr/attendance/clock-in` records one clock-in per employee per database-local work date.
- `POST /api/hr/attendance/clock-out` closes the caller's open attendance record for the current database-local work date.
- `GET /api/hr/announcements` lists current organisation-wide and authorised division announcements.
- `POST /api/hr/announcements` publishes an announcement. Division leads may publish only to their assigned division; executive and super-admin roles may publish organisation-wide or division-specific messages.
- Migration `migrations/0005_attendance_communications.sql` adds attendance and announcement tables. Attendance stores only work date and clock timestamps; no GPS, biometrics, device fingerprinting or continuous tracking is collected.
- The database server's local date determines the work date. Set and verify the PostgreSQL timezone to the organisation's operating timezone before enabling live clocking.
- These endpoints remain unavailable until a real database connection and HR repository are configured.

## Finance and procurement API

- `GET /api/finance/suppliers` and `POST /api/finance/suppliers` manage organisation-scoped supplier records; finance, executive and super-administrator roles only.
- `GET /api/finance/requisitions` lists requests with optional status and division filters. `POST /api/finance/requisitions` submits a purchase request and creates its linked approval record in the same database transaction.
- `POST /api/finance/budgets` allocates a division budget for a fiscal year and currency. `GET /api/finance/budgets` reads the caller's permitted divisions.
- `GET /api/finance/summary` returns pending requisitions, approved commitments and paid expenses for one currency. It does not combine unlike currencies.
- Monetary values are decimal strings at the API boundary and PostgreSQL `numeric(14,2)` in storage; floating-point money inputs are rejected.
- Approval decisions update procurement status through a database trigger. Approval of a requisition increments the matching division/year/currency budget commitment only when sufficient budget exists; otherwise the entire decision transaction is rolled back.
- Migration `migrations/0003_finance_procurement.sql` adds suppliers, division budgets, purchase requisitions, expense records and tenant-aware indexes/constraints.
- A PostgreSQL repository is provided in `src/finance/postgres-finance-repository.ts`. The API remains fail-closed until a real PostgreSQL driver, connection pool, migrations and repository injection are configured. No live financial data is seeded.

## CRM and business development API

- `GET /api/crm/enquiries` lists enquiries with optional division and pipeline-status filters.
- `POST /api/crm/enquiries` registers an enquiry with contact details, reference code, source, division, owner and follow-up date.
- `PATCH /api/crm/enquiries/:enquiryId` updates contact details, ownership, follow-up date and pipeline stage.
- Supported stages: new, qualified, proposal, won, lost and closed.
- Enquiry access is organisation-scoped and division filters are checked against the signed principal. Repository implementations must also enforce tenant and division rules in SQL.
- CRM routes fail closed until a real repository is injected. Contact records are not stored in this API scaffold.


## Partnerships and proposal pipeline

- `GET/POST /api/partnerships/partners` and `PATCH /api/partnerships/partners/:id` maintain organisation-scoped partner records, contact points, relationship owners and partner status.
- `GET/POST /api/partnerships/opportunities` and `PATCH /api/partnerships/opportunities/:id` manage division-owned opportunities, stages, next actions and optional decimal-string value/currency pairs.
- `GET/POST /api/partnerships/proposals` and `PATCH /api/partnerships/proposals/:id` manage proposal records, status and document references. A submitted proposal receives a submission timestamp; accepted, rejected and withdrawn proposals are locked from subsequent status edits.
- Proposal records are version-labelled (initial version 1); create a new version as a separate record with a distinct reference/version through a future revision workflow. The current API does not yet provide binary document storage or automatic contract signing.
- Proposal approval is an internal workflow state, not an electronic signature or authority to bind ARFTECH. External submission and contract execution remain separate controlled actions.
- Migration `migrations/0007_partnerships_proposals.sql` creates tenant-scoped partner, opportunity and proposal tables. Database-level foreign keys enforce organisation membership for owners and same-organisation partner/opportunity links.
- A PostgreSQL repository is available in `src/partnerships/postgres-partnership-repository.ts`; protected routes are mounted in `src/partnerships/routes.ts`. Inject the repository only after a reviewed PostgreSQL adapter, identity provider and migrations are configured. No live partner data is seeded.

## Project management API

- `GET /api/projects` lists validated projects from an injected repository. Optional `divisionId` filtering is checked against the caller's division scope.
- `POST /api/projects` validates project references, titles, status and date order. Creation is limited to super administrators, executives, division leads and project managers, and division-scoped roles cannot create projects outside their assigned divisions.
- Both endpoints fail closed with `503 project_data_source_not_configured` until a real repository is injected. No project records are fabricated.
- Repository methods receive the organisation, verified actor subject and division scope; database implementations must enforce these constraints in SQL.

## Operational data layer

Migration `migrations/0002_operational_data.sql` defines organisations, active membership, tasks, enquiries and approvals. It adds tenant-aware references and query indexes, including membership foreign keys that prevent assigning operational records to users outside the organisation.

The original projects table predates tenant ownership. Its organisation ID remains nullable only as a migration bridge; production is blocked until all existing projects are mapped and a follow-up migration enforces NOT NULL. See [the data-layer plan](../../docs/command-centre-data-layer.md).

`src/data/operational-repository.ts` defines tenant-scoped repository contracts. A PostgreSQL-backed executive overview provider now contains parameterized, organisation-scoped aggregate queries and verifies that the requesting OIDC subject has an active organisation membership before reading metrics. Its SQL client is injected; no PostgreSQL driver, connection pool or production database is configured yet. Every future repository must enforce organisation membership and division/project scope in SQL.

## Division catalogue

The API source of truth mirrors the eight published capability divisions on the ARFTECH corporate services page. Division visibility is filtered by assigned division IDs unless the authenticated principal has organisation-wide executive or super-administrator access.

## Local development

Requirements: Node.js 20 or later.

```sh
npm install
cp .env.example .env
npm run dev
npm test
npm run typecheck
npm run build
```

Health check: `GET /healthz`.

## Security baseline

- Helmet security headers, bounded JSON request bodies and rate limiting.
- No wildcard CORS access.
- Strict bearer-header parsing.
- OIDC signature verification through issuer JWKS, with issuer/audience/expiry validation.
- Typed principal and server-side role/division-scope middleware.
- Request audit middleware emits minimal metadata only; it never records request bodies, query strings, cookies or bearer tokens.
- Audit persistence is injected through an explicit sink; no database or fake audit store is enabled by default.
- No secrets, customer data or production credentials belong in this repository.

## Production integration gates

1. Select the identity provider and configure its exact issuer, audience and JWKS endpoint.
2. Configure MFA, account lifecycle, token revocation and trusted server-side role assignment.
3. Test real provider-issued tokens and negative cases in a non-production environment.
4. Connect a durable audit sink with alerting and retention controls.
5. Provision PostgreSQL only after reviewing plan, recurring cost, region and backup requirements; then apply reviewed migrations.
6. Implement server-side data access policies, dependency review, deployment health checks and restore testing.

The API is intentionally separate from the public static corporate website.


## Contracts and delivery governance

- `GET/POST /api/contracts` and `PATCH /api/contracts/:id` provide a scoped contract register with counterparty, division, contract type, value/currency, effective and expiry dates, renewal notice period and document reference.
- `GET/POST /api/contracts/:id/obligations` and `PATCH /api/contracts/obligations/:id` track responsible party, due date, owner, fulfilment status and evidence reference.
- `GET/POST /api/delivery/milestones` and `PATCH /api/delivery/milestones/:id` track delivery milestones associated with a contract or opportunity.
- Migration `0008_contracts_delivery_governance.sql` adds tenant-scoped contracts, obligations and milestones. Apply only after database backup and migration review.
- Status `approved_for_signature` is an internal gate; `executed` is a recorded business assertion and does not create an electronic signature or validate legal authority. The system does not sign contracts or provide legal advice.
- Contract routes are fail-closed until a reviewed repository, identity provider and database connection are injected. No live contracts are stored by this scaffold.


## Contract repository, renewals and project handover

- `src/contracts/postgres-contract-repository.ts` provides transactional PostgreSQL persistence for contract records, obligations and milestones. Each write records a tenant-scoped event in `contract_governance_events` in the same transaction.
- `GET /api/contracts/renewals?days=60` lists executed/active contracts expiring within a bounded 1–365 day window, subject to organisation membership and division scope. This is a query endpoint; scheduled notifications require a separately configured worker and delivery channel.
- `POST /api/contracts/:id/project-handover` creates a planned project only from an executed/active contract. The project keeps a source-contract link, inherits its division and records the handover event transactionally.
- Migration `0009_contract_audit_handover.sql` adds the governance event table and project source-contract link. The database adapter must implement real transaction semantics.
- The repository is not yet wired to a live database. Do not apply migrations or enable production writes until identity, database connectivity, backups, migration review and authorization tests are in place.

## Controlled migration command

The migration runner is an explicit operator command and is never invoked by API startup. Run it from this package directory so the migration directory resolves to `./migrations`.

```sh
npm run build
MIGRATIONS_ALLOW_APPLY=true npm run db:migrate
```

For production, set `NODE_ENV=production`, `MIGRATIONS_ALLOW_APPLY=true`, `MIGRATIONS_BACKUP_CONFIRMED=true` and `MIGRATIONS_ALLOW_PRODUCTION=true`. The backup flag is an operator attestation, not an automated backup check. The runner acquires a PostgreSQL advisory lock, stores SHA-256 checksums in `schema_migrations`, rejects checksum drift and applies each migration with its history record in one transaction. It does not create or validate backups.

See [the backup and restore runbook](../../../docs/command-centre-backup-restore.md). Never run against production until a database is provisioned, restore testing is complete and the target is explicitly approved.

## Generic OIDC browser sign-in

The API now includes provider-neutral browser sign-in routes, enabled only when all OIDC browser-login settings and PostgreSQL are configured:

- `GET /auth/oidc/login` discovers the provider metadata and redirects using Authorization Code flow with PKCE S256, state and nonce.
- `GET /auth/oidc/callback` consumes the one-time browser-bound transaction, exchanges the authorization code, verifies the ID-token signature/issuer/audience/expiry/issued-at/nonce, and creates a short-lived opaque session.
- `POST /auth/logout` validates the session-bound CSRF token, revokes the local session and clears cookies.

Configure all of these together: `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI`, `OIDC_POST_LOGIN_REDIRECT_URL`, and `OIDC_TRANSACTION_ENCRYPTION_KEY`. The issuer's HTTPS discovery document must advertise HTTPS authorization, token and JWKS endpoints. The transaction key must be 32 random bytes encoded as 64 hexadecimal characters. Never commit real credentials or encryption keys.

The callback accepts only identities already provisioned as active platform users with exactly one active organisation membership and database-assigned roles. It does not auto-register users or grant privileges from ID-token claims. An unprovisioned identity is denied. The CSRF cookie is intentionally readable by the first-party frontend; the frontend must copy it into the `X-CSRF-Token` header for unsafe API methods and logout.

This is a generic implementation, not a claim that a provider has been selected or configured. Browser login remains disabled until the required environment variables and PostgreSQL are provided and tested against the chosen provider. Local logout revokes ARFTECH's session; provider-wide single sign-out is not implemented.

## Super-admin user administration

When PostgreSQL and `OIDC_ISSUER` are configured, the API mounts a protected user-administration router:

- `GET /api/admin/users` lists provisioned users in the current organisation.
- `POST /api/admin/users` provisions a user by their exact OIDC subject, email, display name and initial role assignments.
- `PATCH /api/admin/users/:userId/status` activates or suspends that organisation membership. Suspension revokes every local session for the identity.
- `PUT /api/admin/users/:userId/roles` replaces the user's role assignments.

Every endpoint requires the `super_admin` role. Role changes and membership status changes are written to `audit_events` in the same database transaction. The API validates active division IDs, prevents duplicate assignments, prevents self-suspension and prevents suspending or removing the last active super administrator. Authorization is resolved from database records on each request, so role changes take effect without waiting for the OIDC token to expire.

Provisioning requires the exact stable `sub` value issued by the configured identity provider; it is not an email-based auto-registration flow. Administrators must verify the identity subject against the selected provider before creating the account. No public registration or default administrator is created. Bootstrap the first super administrator through a reviewed, one-time database operation after the production organisation and identity-provider configuration are ready. Do not expose database credentials or bootstrap scripts to ordinary users.

## Security audit register

When PostgreSQL is configured, the API mounts `GET /api/admin/audit-events`. It is restricted to authenticated `super_admin` and `executive` principals and always filters by the principal's organisation ID. Supported query parameters are `q` (action, resource, actor name/email or request ID), `outcome` (`success`, `denied`, `failure`), `from`, `to` (YYYY-MM-DD), `page` and `limit` (10–100). Pagination is bounded; SQL values are parameterized. Audit records are exposed read-only and are never updated or deleted by this endpoint.

The same router exposes `GET /api/admin/audit-summary` for leadership-only organisation totals and per-user activity aggregates. Optional `from` and `to` date filters use the same inclusive date-range semantics. The response includes total, success, denied and failed event counts, distinct attributed actors, and up to 100 staff summaries ordered by activity volume. Aggregates are calculated server-side from the append-only audit store and remain organisation-scoped; unresolved/system events contribute to organisation totals but are not assigned to an individual.

The Command Centre browser includes a read-only Security Audit Centre. User administration and audit administration routers are mounted under the protected `/api/admin` prefix. User administration remains disabled until both PostgreSQL and an OIDC issuer are configured; audit administration requires PostgreSQL. The browser obtains its CSRF value from the short-lived same-origin-readable `__Host-arftech_csrf` cookie created during the OIDC callback and sends it in `X-CSRF-Token`; the session cookie itself remains HttpOnly.

Audit visibility is tenant-scoped. Do not expose raw request bodies, authorization headers, cookies, access tokens or secrets in audit metadata. The current request audit middleware records route template, method, outcome, request ID, IP address and user-agent; administrative write paths additionally record structured action metadata.

## Administrator session management

The super-admin user directory exposes `GET /api/admin/users/:userId/sessions` to list the target user's recent session metadata (up to 100 rows), and `DELETE /api/admin/users/:userId/sessions/:sessionId` to revoke one session. The session identifier is the stored SHA-256 token digest, never the raw browser bearer token. Revocation verifies that the session belongs to the target identity within the caller's organisation and writes a security audit event. Both routes require an authenticated super-admin session and CSRF validation for DELETE. Suspending a user continues to revoke all of that identity's sessions.

Session metadata includes creation, last-seen, expiry, revocation timestamp and reason. It intentionally does not expose session cookies, CSRF tokens or token material. The browser UI presents session history and a per-session revoke action from the user directory. Production use remains gated on a configured HTTPS OIDC deployment and PostgreSQL.


## Approval decision history

Approval submissions and final decisions are recorded in the tenant-scoped `approval_history` table in the same database transaction as the approval change. The authenticated `GET /api/approvals/:approvalId/history` endpoint returns the chronological event trail, including actor, timestamp, decision note and structured metadata. Visibility follows the approval queue rules: approvers can review organisation records; other users can review only requests they submitted or were assigned. The history is not editable through the API. Migration `0016_approval_history.sql` adds tenant-composite foreign keys and a timeline index; apply it only through the normal backed-up migration process.


## Approval authority register

Super administrators can configure organisation-scoped category policies using `GET /api/approvals/policies` and `PUT /api/approvals/policies`. Each policy specifies permitted approver roles, active status and an escalation window from 1 to 720 hours. When a category has a policy, the API enforces its active state and allowed roles at decision time; categories without a policy retain the existing baseline approver-role rules. Policy changes are written to the audit log. The escalation window is configuration only in this release: automatic reminders, multi-stage approvals and monetary thresholds are not yet active. Migration `0017_approval_policies.sql` creates the tenant-scoped policy register.


## Sequential approval stages

Approval policy updates may include an ordered `stages` array (maximum eight). Each stage defines allowed approver roles and may optionally bind the stage to a specific active organisation member. On submission, the policy stages are snapshotted onto the approval record. Only the earliest undecided stage can act. Approval advances to the next stage without closing the request; rejection closes it immediately; approval of the final stage completes the request. Policy changes do not rewrite stages on requests already in progress. Migration `0018_approval_stages.sql` adds the policy templates and per-request stage records.


## Scheduled CRM and approval reminders

The API includes an idempotent reminder runner:

- Command: `npm run notifications:reminders` (from `command-centre/api`).
- It creates in-app notifications for assigned staff with open CRM activities due within the next 24 hours, and escalates approval stages that have exceeded their configured escalation window.
- Database uniqueness keys prevent duplicate reminder notifications on retries; the runner does not send email, SMS or push messages.
- A GitHub Actions workflow at `.github/workflows/arftech-reminders.yml` schedules the runner daily at 08:00 UTC (09:00 West Africa Time) and also supports manual dispatch.
- Before the workflow can run successfully, add the PostgreSQL connection string as the repository Actions secret `DATABASE_URL`. If the database requires SSL, set the repository Actions variable `PGSSL` to `true`; otherwise leave it unset.
- Keep the database credential restricted to Actions secrets. Never put it in source code, workflow YAML, issue comments or logs.
- This workflow runs the existing reminder CLI; it does not apply migrations. Apply reviewed migrations separately through the protected migration procedure.
- Email and push delivery are not configured. The current job creates in-app notifications only.


## CRM quotations and customer communication

The CRM quotation workflow is available under each customer enquiry:
- Staff can prepare and save an itemised quotation with quantity, unit price, discount, delivery fee, tax, notes and validity date.
- Any quotation containing a discount enters `pending_approval`; only `super_admin` or `executive` can approve it.
- Approved or undiscounted draft quotations can be sent to the enquiry's customer email address.
- Email delivery uses the Resend API when configured. Reuse the Command Centre email settings `RESEND_API_KEY` and `EMAIL_FROM`; leave both unset to keep quotation records available without outbound delivery.
- Apply migration `0030_crm_quotations.sql` before using persistent quotations. Do not edit previously applied migration files.
- WhatsApp communication is staff-initiated using a prepared `wa.me` message from the CRM enquiry. It does not use the WhatsApp Business API. SMS and payment processing are not included.
- After an email quotation has been sent, authorised CRM staff can record a customer response as accepted, declined or revision requested, with an optional note. These are staff-entered records of responses received through existing communication channels; no public customer response link or automated customer portal is enabled. Migration `0031_crm_quotation_customer_response.sql` adds the response fields. Apply only through the reviewed, backed-up migration procedure.
- Staff can create a revision copy from a sent, accepted or rejected quotation. The new draft retains the original line items and pricing as a starting point, links back to its parent quotation, receives a new quotation number, and must be edited/re-approved as applicable before it is sent. The original quotation remains unchanged. Migration `0032_crm_quotation_revisions.sql` adds the parent relationship.
- When staff record a customer's acceptance, they can convert the quotation into an operational order. Conversion copies the customer, item and pricing snapshot, keeps the original quotation unchanged, and prevents duplicate orders for the same quotation.
- The Order Register supports the controlled progression `pending_confirmation → confirmed → processing → fulfilled`, with cancellation permitted before fulfilment. Every conversion and status change is audit-recorded and tenant/division scoped.
- Migration `0033_crm_orders.sql` creates the order register. `0034_crm_order_updates.sql` adds append-only fulfilment notes and status history. `0035_crm_order_assignment.sql` adds an optional responsible staff member. `0036_crm_order_fulfilment_checklist.sql` adds a four-step structured fulfilment checklist. `0037_crm_order_delivery_details.sql` adds recipient, phone, address, reference and delivery-instruction fields. `0038_crm_order_dispatch.sql` adds dispatch date, provider/driver details, proof-of-delivery reference and delivered date. `0039_crm_order_delivery_confirmation.sql` adds receiver identity, relationship, confirmation date/time and note. `0040_crm_order_closure.sql` adds closure timestamp, closing staff member and closure note. `0041_crm_order_cases.sql` creates the returns and complaints register. Apply migrations `0030` through `0044` in order using the approved backup and migration procedure before enabling this workflow. This is not a payment or checkout feature; no payment data or gateway is involved.


## CRM orders from accepted quotations

- Apply migrations `0030_crm_quotations.sql`, `0031_crm_quotation_customer_response.sql`, `0032_crm_quotation_revisions.sql`, `0033_crm_orders.sql`, `0034_crm_order_updates.sql`, `0035_crm_order_assignment.sql`, `0036_crm_order_fulfilment_checklist.sql`, and `0037_crm_order_delivery_details.sql` in sequence (plus any earlier required migrations) before using quotation conversion.
- `POST /api/quotations/:quotationId/convert-to-order` creates one tenant-scoped order only after staff have recorded the customer's acceptance, or the quotation is already in the accepted state.
- Conversion copies the accepted quotation's customer details, line items, currency, totals and notes. The quotation remains unchanged. A unique organisation/quotation constraint and row lock prevent duplicate orders; repeat conversion returns the existing order.
- `GET /api/orders` lists orders visible within the signed-in user's organisation and division/ownership scope.
- `PATCH /api/orders/:orderId/status` supports the operational path: pending confirmation → confirmed → processing → fulfilled, with cancellation permitted before fulfilment. Invalid transitions are rejected and status changes are audited.
- Orders are operational records only. This workflow does not collect money, initiate checkout, or integrate a payment provider.
- Migration files are not automatically applied by these routes. Follow the documented migration safety controls and take a verified backup before any production migration.


## Order fulfilment notes and progress history

- The Order Register lets authorised staff add timestamped fulfilment/customer-service notes to an order, such as stock checks, delivery arrangements, customer updates and blockers.
- Staff can open the order progress history to review notes and status transitions, including the actor and timestamp.
- `GET /api/orders/:orderId/updates` returns the latest 100 updates within the caller's organisation and division/ownership scope.
- `POST /api/orders/:orderId/updates` adds a note (1–3,000 characters). Notes are append-only; they cannot be edited or deleted through this API.
- Order status transitions are added to the same history in the status-update transaction. Migration `0034_crm_order_updates.sql` creates the history table and must be applied after `0033`.
- This feature records operational notes; it does not send customer notifications or provide delivery-company tracking.


## Order assignment

- The Order Register can assign an order to one active ARFTECH staff member in the same organisation. The assignment is optional and can be cleared.
- Eligible assignees are active organisation members with operational roles. Division-scoped staff are limited to matching divisions; organisation-wide roles are available across divisions.
- The assigned staff member retains access to that order's register entry and progress history even when their ordinary enquiry visibility would not otherwise include it. All access remains organisation-scoped.
- `GET /api/orders/assignees` lists eligible active staff. `PATCH /api/orders/:orderId/assignee` accepts `{ assigneeUserId: "uuid" }` or `null` to unassign.
- Assignment changes are recorded in the security audit log. Migration `0035_crm_order_assignment.sql` must be applied after `0034`.


## Order fulfilment checklist

- The Order Register provides four structured steps: preparation, quality check, dispatch, and delivery confirmation.
- Staff save the checklist against the order; its state is returned with each order record and remains separate from the order's overall status.
- `PATCH /api/orders/:orderId/checklist` accepts the four boolean fields and enforces organisation/division/ownership/assignment scope. Changes are audit-recorded.
- Migration `0036_crm_order_fulfilment_checklist.sql` adds the JSONB checklist with a database shape constraint. Apply it after migrations `0030`–`0035` using the approved backup and migration procedure.


## Customer service performance dashboard

- The CRM workspace includes a live, access-scoped performance summary for support tickets: total, open, completed, urgent/high-priority open tickets, average feedback rating, low ratings and five-star responses.
- It includes a six-month ticket-volume/completion trend and ticket-category rating summary.
- All aggregates are calculated from support tickets and feedback visible to the signed-in staff member under the organisation/division/assignment access rules.
- Average ticket age is measured from creation to latest update; it is not an SLA or verified resolution-time metric.
- No additional database table or migration is required; the dashboard reads the existing support ticket and feedback records.

## Customer satisfaction and feedback

- Staff can record one customer satisfaction response against a support ticket after its status is `resolved` or `closed`.
- Ratings use a 1–5 scale and capture feedback area, customer name, optional comments and date received.
- Feedback is tenant- and ticket-access-scoped, audited and unique per support ticket to prevent duplicate submissions.
- This is staff-recorded feedback; it does not send surveys or messages automatically.
- Migration `0044_crm_support_feedback.sql` creates the feedback register. Apply after `0043` through the approved backup and migration procedure; it has not been applied automatically.

## Customer support communication history

- Staff can record incoming and outgoing email, phone and WhatsApp conversations, plus internal notes, against an existing support ticket.
- This is a manual activity log only: it does not send email, SMS or WhatsApp messages and does not connect to paid messaging gateways.
- Each entry records its channel, direction, optional subject, conversation summary, occurrence time and staff author.
- Communication history is organisation-, division- and ticket-access-scoped. Entries are append-only; staff add a correction as a new note rather than overwriting an earlier record.
- Migration \`0043_crm_support_communications.sql\` creates the append-only communication history table and tenant-matched ticket foreign key. Apply after \`0042\` through the approved backup and migration process; it has not been applied automatically.

## Customer support and service desk

- Authenticated staff can create support tickets for general, product, service, technical, billing, delivery or other customer requests.
- Tickets capture customer contact details, subject, request description, priority, status, optional assignee and resolution.
- Statuses: new, open, pending customer, resolved and closed. A resolution note is required before marking a ticket resolved.
- Ticket listing and updates are organisation-, division- and ownership-scoped; assignment targets must be active organisation members. Create/update actions are audited without copying customer contact details into audit metadata.
- Migration \`0042_crm_support_tickets.sql\` creates the service desk queue and indexes. Apply after \`0041\` using the approved backup and migration procedure; it is not applied automatically.

## Order returns and complaints

- Staff can record a return or complaint against an existing order with a reason and detailed description.
- Case status can be tracked as open, under review, awaiting customer, resolved or rejected. A resolution is required when marking a case resolved.
- Case creation and updates are restricted to authenticated, active organisation members with access to the linked order; both actions create audit events.
- Migration \`0041_crm_order_cases.sql\` creates the case register and indexes. Apply after \`0040\` using the approved backup and migration procedure; it is not applied automatically.

## Order completion and closure

- Fulfilled is no longer available through the ordinary status-update endpoint. Staff must use the dedicated \`POST /api/orders/:orderId/close\` action.
- Closure is permitted only for a processing order after all four checklist stages are complete and the delivered date, receiver name, customer confirmation date and time are recorded.
- The closure action stores the closure timestamp, closing staff member and optional closure note, and writes an audit event. The closure note itself is not copied into audit metadata.
- Migration \`0040_crm_order_closure.sql\` adds the closure fields. Apply after \`0039\` using the approved backup and migration procedure; it is not applied automatically.

## Customer delivery confirmation

- The Order Register records the name of the person who physically received the order, their relationship to the customer, the confirmation date and time, and an optional note.
- Receiver name, date and time must be entered together. The staff member making the entry is identified in the audit trail; the receiver's details and note are not copied into audit metadata.
- \`PATCH /api/orders/:orderId/delivery-confirmation\` is restricted to authorised staff within the same organisation/division/ownership/assignment scope.
- Migration \`0039_crm_order_delivery_confirmation.sql\` adds the confirmation fields. Apply after \`0038\` through the approved backup and migration procedure; it is not applied automatically.

## Dispatch and delivery record

- Staff can record the dispatch date, delivery company/provider, driver or handler name and phone, proof-of-delivery reference, and delivered date.
- The delivered date cannot be earlier than the dispatch date; a dispatch date is required before a delivered date can be saved.
- \`PATCH /api/orders/:orderId/dispatch-details\` uses the same tenant/division/ownership/assignment access scope as order operations. Audit metadata records field-presence flags only, not driver contact details or proof references.
- Migration \`0038_crm_order_dispatch.sql\` adds the dispatch and delivery fields. Apply after \`0037\` through the approved, backed-up migration procedure; it is not applied automatically.

## Order delivery details

- Staff can record the delivery recipient's name, phone number and address, plus an optional delivery reference/tracking number and delivery instructions.
- Recipient name, phone and address must be supplied together; reference and instructions are optional.
- `PATCH /api/orders/:orderId/delivery-details` validates input and applies the same organisation/division/ownership/assignment access scope as order operations. Updates are audit-recorded without placing customer contact details in the audit metadata.
- Migration `0037_crm_order_delivery_details.sql` adds the fields and a database completeness constraint. Apply after migrations `0030`–`0036` using the approved backup and migration procedure.


## ARFTECH National Delivery Pricing Engine

The Store fulfilment workspace now provides a national pricing engine for the Abuja/FCT, Kano and Lagos dispatch centres.

- GET /api/store-fulfilment/national-pricing returns the three fee profiles, all 37 destination-state classifications for each centre, and the latest audit entries. Read/write access is restricted to super_admin and executive.
- PATCH /api/store-fulfilment/national-pricing/profiles/:dispatchState updates the local, neighbouring, other and far-distance fees. The request requires a reason; prices are stored as integer kobo.
- PUT /api/store-fulfilment/national-pricing/classifications/:dispatchState updates destination-state categories in one request. Categories are local, neighbouring, other, far_distance or unconfigured.
- POST /api/internal/store/delivery-quote is a private service-binding endpoint protected by the Store operations secret. It resolves a destination-LGA override first, then the dispatch-centre profile and state classification. An unconfigured or suspended route returns HTTP 409 and must not proceed to payment.
- Destination-LGA/state route overrides remain managed in the Store fulfilment rate table. Create, edit and activation changes require an administrator reason and are written to store_delivery_pricing_audit.
- Initial profiles: Abuja/FCT ₦2,700 local / ₦6,000 neighbouring / ₦7,000 other / ₦8,000 far-distance; Kano ₦2,000 / ₦4,000 / ₦5,000 / ₦6,000; Lagos ₦4,000 / ₦5,000 / ₦7,000 / ₦7,000.
- The initial verified neighbouring-state assignments are FCT → Niger, Kaduna, Nasarawa and Kogi; Kano → Katsina, Jigawa, Bauchi and Kaduna; Lagos → Ogun. Remaining destinations are deliberately unconfigured until Operations assigns Other or Far-distance. This avoids inventing a distance band or charging an unverified amount.
- Migration 0067_national_delivery_pricing_engine.sql creates the pricing profiles, state categories and append-only audit table. Apply it only through the protected production migration workflow after creating a restorable Neon production backup and confirming the production target.
- The customer Platform API calls the private Command Centre quote endpoint through the existing COMMAND_CENTRE_API service binding. It groups stock reservations by canonical dispatch state, charges each configured dispatch centre once, sums the fees, and stores the route breakdown in the order quote snapshot. Unknown origin states and unconfigured destination routes fail closed.
- No wallet funding, Paystack settlement, stock deduction, product catalogue, airtime or data transaction logic is changed by this delivery-pricing release.
