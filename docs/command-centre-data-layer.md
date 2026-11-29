# Command Centre operational data layer

## What this milestone adds

- Tenant root: `organisations`.
- Explicit user-to-organisation membership and membership lifecycle.
- Operational tables for tasks, enquiries and approval requests.
- Organisation and division indexes for dashboard/work-queue queries.
- Composite project foreign key on tasks to prevent a task from pointing at a project in another organisation.
- Optional organisation association on audit events.
- A TypeScript repository contract whose query scope always includes organisation and actor context.

## Migration safety

Migration `0002_operational_data.sql` is source code only. No database has been created or modified.

The original foundation's `projects` table predates tenant ownership. Its new `organisation_id` column is therefore nullable in this migration to avoid silently assigning legacy projects to an organisation. Before production:
1. Create the approved organisation record.
2. Map every existing project to its verified organisation.
3. Verify there are no unmapped projects.
4. Apply a follow-up migration making `projects.organisation_id` NOT NULL.
5. Add organisation membership checks to the selected identity-provider integration.
6. Test cross-tenant and cross-division access denial against a real PostgreSQL instance.

Do not expose operational endpoints until these steps and the database repository are implemented.

## Authorization rules

- Every read and write must include the authenticated organisation ID.
- The server must verify active organisation membership.
- Division leads and scoped staff may access only assigned divisions/projects.
- Client/partner access must be explicitly scoped to permitted records.
- Never fetch broad tenant data and filter it in application memory.
- Approval decisions and their audit events must be committed atomically.
- Runtime DB credentials should have least privilege; audit rows must remain append-only.

## Deliberately not done

No PostgreSQL instance, Render upgrade, credentials, identity provider, seed users, fake operational records or public admin interface have been provisioned. The repository interfaces are contracts, not a claim that database queries are live.
