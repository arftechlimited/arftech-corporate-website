import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import pg from "pg";
import { runMigrations } from "../dist/database/migration-runner.js";
import { PostgresDatabase } from "../dist/database/postgres-database.js";
import { PostgresNotificationRepository } from "../dist/notifications/postgres-notification-repository.js";
import { generateCrmFollowUpReminders } from "../dist/notifications/reminder-service.js";

const { Pool } = pg;
const adminUrl = new URL(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: adminUrl.toString() });
const databaseName = `notification_test_${randomUUID().replaceAll("-", "")}`;
let pool, db;
try {
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  adminUrl.pathname = `/${databaseName}`;
  const connectionString = adminUrl.toString();
  pool = new Pool({ connectionString, max: 4 });
  await runMigrations(pool, { directory: join(process.cwd(), "migrations") });
  db = new PostgresDatabase({ connectionString, maxConnections: 4 });
  const organisationId = randomUUID(), userId = randomUUID(), accountId = randomUUID();
  await db.query(
    "INSERT INTO organisations (id,legal_name,slug) VALUES ($1::uuid,'Notification Tenant',$2)",
    [organisationId, `notification-${organisationId}`],
  );
  await db.query(
    `INSERT INTO platform_users (id,identity_provider,identity_subject,display_name,email)
     VALUES ($1::uuid,'test-idp','notification-subject','Notification User','notification@example.test')`,
    [userId],
  );
  await db.query(
    "INSERT INTO organisation_memberships (organisation_id,user_id,membership_status,joined_at) VALUES ($1::uuid,$2::uuid,'active',now())",
    [organisationId,userId],
  );
  const repo = new PostgresNotificationRepository(db);
  const scope = { organisationId, actorSubject: "notification-subject" };
  const defaults = await repo.listPreferences(scope);
  assert.equal(defaults.length, 7, "all event preferences default to enabled");
  assert.ok(defaults.every(item => item.inAppEnabled === true));

  const disabled = await repo.updatePreference(scope,"task_assignment",false);
  assert.deepEqual(disabled,{eventType:"task_assignment",inAppEnabled:false});
  const suppressed = await repo.create(organisationId,{
    recipientUserId:userId,eventType:"task_assignment",title:"Assigned",body:"A task was assigned",
    dedupeKey:"task-assignment-test",
  });
  assert.equal(suppressed,null,"disabled preferences suppress in-app notification creation");

  await db.query(
    "INSERT INTO crm_accounts (id,organisation_id,legal_name) VALUES ($1::uuid,$2::uuid,'Reminder Test Account')",
    [accountId,organisationId],
  );
  const activityId = randomUUID();
  await db.query(
    `INSERT INTO crm_activities
      (id,organisation_id,account_id,activity_type,subject,due_at,owner_user_id,created_by_user_id)
     VALUES ($1::uuid,$2::uuid,$3::uuid,'task','Prepare overdue follow-up',now()-interval '1 hour',$4::uuid,$4::uuid)`,
    [activityId,organisationId,accountId,userId],
  );
  await repo.updatePreference(scope,"crm_follow_up_due",false);
  assert.deepEqual(await generateCrmFollowUpReminders(db),{created:0},
    "database trigger applies notification preference to scheduled reminder inserts");
  await repo.updatePreference(scope,"crm_follow_up_due",true);
  assert.deepEqual(await generateCrmFollowUpReminders(db),{created:1});
  assert.deepEqual(await generateCrmFollowUpReminders(db),{created:0},
    "daily dedupe key prevents duplicate reminder delivery on repeated job runs");

  const systemNotice = await repo.create(organisationId,{
    recipientUserId:userId,eventType:"system_notice",title:"Welcome",body:"Your workspace is ready",
    dedupeKey:"welcome-notice",
  });
  assert.ok(systemNotice?.id);
  const duplicate = await repo.create(organisationId,{
    recipientUserId:userId,eventType:"system_notice",title:"Welcome",body:"Your workspace is ready",
    dedupeKey:"welcome-notice",
  });
  assert.equal(duplicate.id,systemNotice.id,"retries return the existing notification");
  assert.equal(await repo.unreadCount(scope),2);
  const inbox = await repo.list(scope,false);
  assert.equal(inbox.length,2);
  await repo.markRead(scope,systemNotice.id);
  assert.equal(await repo.unreadCount(scope),1);
  const attempts = await db.query("SELECT count(*)::int AS count FROM notification_delivery_attempts");
  assert.equal(attempts.rows[0].count,2);
  process.stdout.write("Notification PostgreSQL checks passed: tenant preferences, suppression, scheduled reminders, daily idempotency, inbox, read state and delivery history.\\n");
} finally {
  await db?.close();
  await pool?.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
}
