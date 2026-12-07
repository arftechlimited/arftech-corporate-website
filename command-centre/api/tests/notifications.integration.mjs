import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import pg from "pg";
import { runMigrations } from "../dist/database/migration-runner.js";
import { PostgresDatabase } from "../dist/database/postgres-database.js";
import { PostgresNotificationRepository } from "../dist/notifications/postgres-notification-repository.js";
import { generateApprovalEscalationReminders, generateCrmFollowUpReminders } from "../dist/notifications/reminder-service.js";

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
  // DROP DATABASE ... WITH (FORCE) can report PostgreSQL shutdown (57P01)
  // to an idle pg Pool client during cleanup. Handle that expected teardown
  // event so it cannot become an unhandled EventEmitter error; real query
  // failures still fail the awaited assertions above.
  pool.on("error", error => {
    if (error.code !== "57P01") {
      process.stderr.write(`[notifications-test] idle PostgreSQL client error: ${error.message.slice(0, 300)}\\n`);
    }
  });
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
  assert.equal(defaults.length, 8, "all event preferences default to enabled");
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


  const financeUserId = randomUUID(), executiveUserId = randomUUID(), approvalId = randomUUID();
  await db.query(
    `INSERT INTO platform_users (id,identity_provider,identity_subject,display_name,email)
     VALUES ($1::uuid,'test-idp','finance-escalation-subject','Finance Reviewer','finance@example.test'),
            ($2::uuid,'test-idp','executive-escalation-subject','Executive Reviewer','executive@example.test')`,
    [financeUserId,executiveUserId],
  );
  await db.query(
    `INSERT INTO organisation_memberships (organisation_id,user_id,membership_status,joined_at)
     VALUES ($1::uuid,$2::uuid,'active',now()),($1::uuid,$3::uuid,'active',now())`,
    [organisationId,financeUserId,executiveUserId],
  );
  await db.query(
    `INSERT INTO user_roles (id,user_id,role) VALUES ($1::uuid,$2::uuid,'finance'),($3::uuid,$4::uuid,'executive')`,
    [randomUUID(),financeUserId,randomUUID(),executiveUserId],
  );
  await db.query(
    `INSERT INTO approval_policies (id,organisation_id,approval_type,approver_roles,escalation_hours,active,created_by_user_id,updated_by_user_id)
     VALUES ($1::uuid,$2::uuid,'Purchase approval',ARRAY['finance','executive']::text[],1,true,$3::uuid,$3::uuid)`,
    [randomUUID(),organisationId,userId],
  );
  await db.query(
    `INSERT INTO approvals (id,organisation_id,requested_by_user_id,approval_type,resource_type,resource_id,summary,status,created_at,updated_at)
     VALUES ($1::uuid,$2::uuid,$3::uuid,'Purchase approval','purchase_order','PO-ESC-1','Overdue purchase approval','pending',now()-interval '2 hours',now()-interval '2 hours')`,
    [approvalId,organisationId,userId],
  );
  await db.query(
    `INSERT INTO approval_stages (id,organisation_id,approval_id,stage_number,approver_roles)
     VALUES ($1::uuid,$2::uuid,$3::uuid,1,ARRAY['finance']::text[])`,
    [randomUUID(),organisationId,approvalId],
  );

  const recentlyAdvancedApprovalId = randomUUID();
  await db.query(
    `INSERT INTO approvals (id,organisation_id,requested_by_user_id,approval_type,resource_type,resource_id,summary,status,created_at,updated_at)
     VALUES ($1::uuid,$2::uuid,$3::uuid,'Purchase approval','purchase_order','PO-ESC-2','Recently advanced approval','pending',now()-interval '3 hours',now())`,
    [recentlyAdvancedApprovalId,organisationId,userId],
  );
  await db.query(
    `INSERT INTO approval_stages (id,organisation_id,approval_id,stage_number,approver_roles,decision,decided_by_user_id,decided_at)
     VALUES ($1::uuid,$2::uuid,$3::uuid,1,ARRAY['finance']::text[],'approved',$4::uuid,now()),
            ($5::uuid,$2::uuid,$3::uuid,2,ARRAY['executive']::text[],NULL,NULL,NULL)`,
    [randomUUID(),organisationId,recentlyAdvancedApprovalId,financeUserId,randomUUID()],
  );
  await db.query(
    `INSERT INTO approval_history (id,organisation_id,approval_id,event_type,actor_user_id,metadata,created_at)
     VALUES ($1::uuid,$2::uuid,$3::uuid,'stage_approved',$4::uuid,'{"completedStage":1,"nextStage":2}'::jsonb,now())`,
    [randomUUID(),organisationId,recentlyAdvancedApprovalId,financeUserId],
  );

  assert.deepEqual(await generateApprovalEscalationReminders(db),{approvalsEscalated:1,notificationsCreated:2},
    "overdue stage notifies current finance authority and configured executive oversight");
  assert.deepEqual(await generateApprovalEscalationReminders(db),{approvalsEscalated:0,notificationsCreated:0},
    "stage history and recipient dedupe keys prevent repeat escalation");
  const escalationHistory = await db.query(
    "SELECT event_type,metadata->>'stageNumber' AS stage_number FROM approval_history WHERE organisation_id=$1::uuid AND approval_id=$2::uuid",
    [organisationId,approvalId],
  );
  assert.deepEqual(escalationHistory.rows,[{event_type:"escalated",stage_number:"1"}]);
  const advancedHistory = await db.query("SELECT count(*)::int AS count FROM approval_history WHERE organisation_id=$1::uuid AND approval_id=$2::uuid AND event_type='escalated'",[organisationId,recentlyAdvancedApprovalId]);
  assert.equal(advancedHistory.rows[0].count,0,"the next stage gets a fresh escalation clock even when the overall request is old");
  const escalationInbox = await db.query(
    "SELECT count(*)::int AS count FROM user_notifications WHERE organisation_id=$1::uuid AND resource_id=$2::uuid AND event_type='approval_escalated'",
    [organisationId,approvalId],
  );
  assert.equal(escalationInbox.rows[0].count,2);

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
  assert.equal(attempts.rows[0].count,4, "CRM, escalation, and welcome in-app inserts each record delivery history");
  process.stdout.write("Notification PostgreSQL checks passed: tenant preferences, suppression, CRM and approval reminders, stage escalation idempotency, inbox, read state and delivery history.\\n");
} finally {
  await db?.close();
  await pool?.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
}
