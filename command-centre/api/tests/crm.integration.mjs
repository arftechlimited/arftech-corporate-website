import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import pg from "pg";
import { runMigrations } from "../dist/database/migration-runner.js";
import { PostgresDatabase } from "../dist/database/postgres-database.js";
import { PostgresCrmRepository } from "../dist/crm/postgres-crm-repository.js";
const { Pool } = pg;
const adminUrl = new URL(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: adminUrl.toString() });
const databaseName = `crm_test_${randomUUID().replaceAll("-", "")}`;
let pool, db;
try {
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  adminUrl.pathname = `/${databaseName}`;
  const connectionString = adminUrl.toString();
  pool = new Pool({ connectionString, max: 5 });
  // Forced database teardown can close idle pooled clients with PostgreSQL 57P01.
  pool.on("error", (error) => {
    if (error.code !== "57P01") process.stderr.write(`Unexpected CRM test pool error: ${error.message}\\n`);
  });
  await runMigrations(pool, { directory: join(process.cwd(), "migrations") });
  db = new PostgresDatabase({ connectionString, maxConnections: 5 });
  const orgA = randomUUID(), orgB = randomUUID();
  const userA = randomUUID(), userB = randomUUID();
  const divA = "software-engineering-digital-platforms";
  const divB = "artificial-intelligence-automation";
  await db.query(
    "INSERT INTO organisations (id, legal_name, slug) VALUES ($1::uuid, 'CRM Tenant A', $2), ($3::uuid, 'CRM Tenant B', $4)",
    [orgA, `crm-a-${orgA}`, orgB, `crm-b-${orgB}`],
  );
  await db.query(
    `INSERT INTO platform_users (id, identity_provider, identity_subject, display_name, email)
     VALUES ($1::uuid, 'test-idp', 'crm-subject-a', 'CRM User A', 'crm-a@example.test'),
            ($2::uuid, 'test-idp', 'crm-subject-b', 'CRM User B', 'crm-b@example.test')`,
    [userA, userB],
  );
  await db.query(
    `INSERT INTO organisation_memberships (organisation_id, user_id, membership_status, joined_at)
     VALUES ($1::uuid, $2::uuid, 'active', now()), ($3::uuid, $4::uuid, 'active', now())`,
    [orgA, userA, orgB, userB],
  );
  const crm = new PostgresCrmRepository(db);
  const scopeA = { organisationId: orgA, actorSubject: "crm-subject-a", divisionIds: [divA], organisationWide: false };
  const scopeB = { organisationId: orgB, actorSubject: "crm-subject-b", divisionIds: [divB], organisationWide: false };
  const enquiryA = await crm.create(scopeA, {
    referenceCode: `ENQ-${orgA.slice(0, 8)}`, divisionId: divA,
    contactName: "Test Contact A", contactEmail: "contact-a@example.test",
    contactPhone: "+2348000000000", subject: "Enterprise platform enquiry",
    source: "website", ownerUserId: userA,
  });
  await crm.create(scopeB, {
    referenceCode: `ENQ-${orgB.slice(0, 8)}`, divisionId: divB,
    contactName: "Test Contact B", subject: "AI automation enquiry", ownerUserId: userB,
  });
  const listedA = await crm.list(scopeA, {});
  assert.equal(listedA.length, 1);
  assert.equal(listedA[0].id, enquiryA.id, "CRM listing is tenant isolated");
  const updated = await crm.update(scopeA, enquiryA.id, { status: "qualified", nextActionAt: "2027-01-15T10:00:00.000Z" });
  assert.equal(updated.status, "qualified");
  assert.ok(updated.nextActionAt);
  assert.equal(await crm.update(scopeB, enquiryA.id, { status: "won" }), null,
    "another tenant cannot update the enquiry");
  await assert.rejects(crm.create(scopeB, {
    referenceCode: `BAD-${orgB.slice(0, 8)}`, divisionId: divA,
    contactName: "Cross Division", subject: "Must be denied",
  }), /division_scope_denied/);
  await assert.rejects(crm.create(scopeA, {
    referenceCode: `BADOWNER-${orgA.slice(0, 8)}`, divisionId: divA,
    contactName: "Invalid Owner", subject: "Must be denied", ownerUserId: userB,
  }), /enquiry_owner_must_be_active_tenant_member/);
  const account = await crm.createAccount(scopeA, {
    divisionId: divA, accountType: "company", legalName: "Northstar Systems Ltd",
    displayName: "Northstar", ownerUserId: userA, industry: "Technology",
  });
  assert.equal(account.legalName, "Northstar Systems Ltd");
  const contact = await crm.createContact(scopeA, {
    accountId: account.id, firstName: "Ada", lastName: "Okafor",
    email: "ADA@EXAMPLE.TEST", phone: "+234 800 111 2222", isPrimary: true,
  });
  assert.equal(contact.accountId, account.id);
  const duplicates = await crm.findContactDuplicates(scopeA, "ada@example.test");
  assert.equal(duplicates.length, 1, "normalized email finds possible duplicate");
  assert.equal(duplicates[0].id, contact.id);
  const activity = await crm.createActivity(scopeA, {
    divisionId: divA, accountId: account.id, contactId: contact.id,
    activityType: "meeting", subject: "Discovery meeting", description: "Initial discovery",
    dueAt: "2027-01-16T10:00:00.000Z", ownerUserId: userA,
  });
  assert.equal(activity.accountId, account.id);
  const timeline = await crm.listActivities(scopeA, account.id);
  assert.equal(timeline.length, 1, "account timeline returns linked activity");

  const updatedAccount = await crm.updateAccount(scopeA, account.id, { legalName: "Northstar Systems Group Ltd", status: "customer" });
  assert.equal(updatedAccount.legalName, "Northstar Systems Group Ltd");
  assert.equal(updatedAccount.status, "customer");

  const updatedContact = await crm.updateContact(scopeA, contact.id, { firstName: "Ada-Mae", jobTitle: "Chief Technology Officer" });
  assert.equal(updatedContact.firstName, "Ada-Mae");
  assert.equal(updatedContact.jobTitle, "Chief Technology Officer");

  const completedActivity = await crm.updateActivity(scopeA, activity.id, { completed: true, outcome: "Discovery completed" });
  assert.ok(completedActivity.completedAt, "activity completion records a timestamp");
  assert.equal(completedActivity.outcome, "Discovery completed");
  const reopenedActivity = await crm.updateActivity(scopeA, activity.id, {
    completed: false, dueAt: "2020-01-01T10:00:00.000Z",
  });
  assert.equal(reopenedActivity.completedAt, null, "activity can be reopened");
  const upcomingActivity = await crm.createActivity(scopeA, {
    divisionId: divA, accountId: account.id, contactId: contact.id,
    activityType: "task", subject: "Prepare proposal follow-up",
    dueAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(), ownerUserId: userA,
  });
  const followUps = await crm.listFollowUps(scopeA, divA);
  assert.deepEqual(followUps.map(x => x.id), [activity.id, upcomingActivity.id],
    "follow-up queue orders overdue work before upcoming due work");
  const otherTenantFollowUps = await crm.listFollowUps(scopeB);
  assert.equal(otherTenantFollowUps.length, 0, "follow-up queue is tenant isolated");
  const activitySummary = await crm.getActivitySummary(scopeA, divA);
  assert.deepEqual(activitySummary, { total: 2, open: 2, overdue: 1, completed: 0, dueNext7Days: 1 },
    "activity summary aggregates only visible division records, including upcoming follow-ups");
  const hiddenSummary = await crm.getActivitySummary(scopeB);
  assert.equal(hiddenSummary.total, 0, "activity summary is tenant isolated");
  const overdue = await crm.listActivities(scopeA, account.id, undefined, { overdue: true });
  assert.equal(overdue.length, 1, "overdue filter returns unfinished activities past due");
  assert.equal(overdue[0].id, activity.id);
  const assigned = await crm.listActivities(scopeA, account.id, undefined, { ownerUserId: userA });
  assert.equal(assigned.length, 2, "owner filter returns all activities assigned to the owner");
  const wrongOwner = await crm.listActivities(scopeA, account.id, undefined, { ownerUserId: userB });
  assert.equal(wrongOwner.length, 0, "owner filter does not expose another tenant's work");
  const wrongDivision = await crm.listActivities(scopeA, account.id, undefined, { divisionId: divB });
  assert.equal(wrongDivision.length, 0, "division filter respects the user's division scope");

  const otherAccount = await crm.createAccount(scopeA, {
    divisionId: divA, accountType: "company", legalName: "Separate Account Ltd", ownerUserId: userA,
  });
  await assert.rejects(crm.createActivity(scopeA, {
    accountId: otherAccount.id, contactId: contact.id,
    activityType: "note", subject: "Mismatched account/contact",
  }), /crm_contact_account_mismatch/);
  await assert.rejects(crm.createContact(scopeB, {
    accountId: account.id, firstName: "Cross", email: "cross@example.test",
  }), /crm_account_not_found_or_forbidden/);
  await assert.rejects(crm.createActivity(scopeB, {
    accountId: account.id, activityType: "note", subject: "Cross tenant activity",
  }), /crm_account_not_found_or_forbidden/);
  const audit = await db.query(
    "SELECT action FROM audit_events WHERE organisation_id = $1::uuid ORDER BY occurred_at",
    [orgA],
  );
  assert.deepEqual(audit.rows.map(row => row.action), [
    "crm.enquiry.created",
    "crm.enquiry.updated",
    "crm.account.created",
    "crm.contact.created",
    "crm.activity.created",
    "crm.account.updated",
    "crm.contact.updated",
    "crm.activity.updated",
    "crm.activity.updated",
    "crm.activity.created",
    "crm.account.created",
  ], "CRM creates, edits and activity completion changes are all audited");
  process.stdout.write("CRM PostgreSQL checks passed: enquiries, accounts, contacts, duplicate matching, activity timelines, prioritised follow-ups, tenant/division isolation, ownership validation and audit history.\\n");
} finally {
  await db?.close();
  await pool?.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
}
