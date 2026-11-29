# ARFTECH data foundation (proposal)

This is the first relational model for the corporate website's enquiry and project-intake workflow. It is a design artefact only: no database has been provisioned and no customer data is being collected by this API yet.

## Initial records

- **contacts** — minimum contact details needed to respond to a person.
- **organisations** — optional company, public body, nonprofit, or institution linked to an enquiry.
- **enquiries** — general, services, partnership, support, and media messages, with a small operational status lifecycle.
- **project_requests** — structured project brief and optional budget/timing, linked one-to-one with its originating enquiry.
- **project_activity** — chronological status and work notes for a project request.

## Relationship outline

```text
organisations 0..1 ── * contacts
contacts      1    ── * enquiries
organisations 0..1 ── * enquiries
enquiries     1    ── 0..1 project_requests
project_requests 1 ── * project_activity
```

## Status flows

- Enquiry: `new → assigned → in_progress → resolved → closed`; `spam` is an administrative terminal state.
- Project: `received → reviewing → proposal_preparation → proposal_sent → approved → in_delivery → completed`. A request may instead be declined or cancelled.

## Before production

1. Confirm the fields and lifecycle with the ARFTECH team.
2. Select a managed PostgreSQL provider and approve its recurring cost.
3. Create a versioned migration and apply it to a non-production database first.
4. Add request validation, abuse/rate protection, staff authentication, role-based access, audit logging, backups, retention, and privacy controls.
5. Add integration tests against a disposable PostgreSQL database.
6. Connect the website contact form only after the API and privacy notice are ready.

Do not add BVN, NIN, passwords, payment credentials, or identity-document uploads to this initial workflow. The SQL migration is not intended to be run against production as-is.
