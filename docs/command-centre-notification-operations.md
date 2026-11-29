# Command Centre notification operations

## User preferences

The authenticated inbox exposes:

- `GET /api/notifications/preferences` — returns all eight event categories. Missing preference rows default to enabled.
- `PUT /api/notifications/preferences/:eventType` — body: `{"inAppEnabled":false}` or `{"inAppEnabled":true}`.

Preference writes are scoped to the caller's active organisation membership. A database trigger enforces preferences for every in-app notification insert, including notifications created by business-event transactions and scheduled jobs.

## CRM follow-up reminders

The job entry point is:

```sh
cd command-centre/api
npm run build
npm run notifications:reminders
```

It creates in-app reminders for unfinished, owned CRM activities due within the next 24 hours or already overdue. The idempotency key permits at most one reminder per activity per UTC calendar day. Each successful in-app insert receives a delivery-attempt record.

Suggested schedule once a production PostgreSQL database and API environment are provisioned:

- Render Cron expression: `0 * * * *` (hourly, UTC).
- Command: `cd command-centre/api && npm run notifications:reminders`.
- Required secret: `DATABASE_URL`; set `PGSSL=true` when the database requires TLS.

This repository change does not create or enable a Render Cron service. Render cron runs are billable, use UTC, and should only be configured after the production database is provisioned and the operating cost is approved. The job is short-lived and exits after one batch.

## Approval-stage escalation

The same hourly command also checks pending approvals against each category policy's `escalation_hours`. The clock starts when the current stage begins: the request creation time for stage one, or the `stage_approved` history timestamp for a later stage. Once overdue, the job sends one in-app `approval_escalated` notification to active members assigned to or holding the current stage authority, plus configured `executive` and `super_admin` oversight roles. A stage-scoped history event records the escalation. Repeated hourly runs do not resend the same stage escalation.

Escalation is notification and oversight only: it does not change the active stage, grant decision rights, or approve/reject the request. A later stage starts its own escalation clock. Notification preferences apply, and external email/SMS/push are not sent.

## Delivery boundaries

Only in-app delivery is enabled. Email, SMS and push are not sent by this job. The delivery-attempt table is a record of in-app creation, not evidence of an external provider delivery. The production database migration must be applied through the reviewed migration procedure before the scheduled command can run in production.
