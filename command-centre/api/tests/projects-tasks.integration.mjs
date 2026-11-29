import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
const { Pool } = pg;
import { join } from "node:path";
import { runMigrations } from "../dist/database/migration-runner.js";
import { PostgresDatabase } from "../dist/database/postgres-database.js";
import { PostgresProjectRepository } from "../dist/projects/postgres-project-repository.js";
import { PostgresTaskRepository } from "../dist/tasks/postgres-task-repository.js";

const adminUrl = new URL(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: adminUrl.toString() });
const databaseName = `operational_test_${randomUUID().replaceAll("-", "")}`;
let pool;
let db;
try {
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  adminUrl.pathname = `/${databaseName}`;
  const connectionString = adminUrl.toString();
  pool = new Pool({ connectionString, max: 6 });
  // DROP DATABASE ... WITH (FORCE) may emit 57P01 for idle pooled clients during teardown.
  pool.on("error", (error) => {
    if (error.code !== "57P01") {
      process.stderr.write(`Unexpected operational test pool error: ${error.message}\\n`);
    }
  });
  await runMigrations(pool, { directory: join(process.cwd(), "migrations") });
  db = new PostgresDatabase({ connectionString, maxConnections: 6 });

  const orgA = randomUUID(), orgB = randomUUID();
  const userA = randomUUID(), userB = randomUUID();
  const divA = "software-engineering-digital-platforms";
  const divB = "artificial-intelligence-automation";
  await db.query(
    "INSERT INTO organisations (id, legal_name, slug) VALUES ($1::uuid, 'Tenant A', $2), ($3::uuid, 'Tenant B', $4)",
    [orgA, `tenant-a-${orgA}`, orgB, `tenant-b-${orgB}`],
  );
  await db.query(
    `INSERT INTO platform_users (id, identity_provider, identity_subject, display_name, email)
     VALUES ($1::uuid, 'test-idp', 'subject-a', 'User A', 'a@example.test'),
            ($2::uuid, 'test-idp', 'subject-b', 'User B', 'b@example.test')`,
    [userA, userB],
  );
  await db.query(
    `INSERT INTO organisation_memberships (organisation_id, user_id, membership_status, joined_at)
     VALUES ($1::uuid, $2::uuid, 'active', now()), ($3::uuid, $4::uuid, 'active', now())`,
    [orgA, userA, orgB, userB],
  );

  const projects = new PostgresProjectRepository(db);
  const tasks = new PostgresTaskRepository(db);
  const scopeA = { organisationId: orgA, actorSubject: "subject-a", divisionIds: [divA], organisationWide: false };
  const scopeB = { organisationId: orgB, actorSubject: "subject-b", divisionIds: [divB], organisationWide: false };
  const projectA = await projects.create(scopeA, {
    referenceCode: `A-${orgA.slice(0, 8)}`, divisionId: divA, title: "Tenant A project", status: "active",
  });
  await projects.create(scopeB, {
    referenceCode: `B-${orgB.slice(0, 8)}`, divisionId: divB, title: "Tenant B project", status: "planned",
  });
  const visibleA = await projects.list(scopeA);
  assert.equal(visibleA.length, 1);
  assert.equal(visibleA[0].id, projectA.id, "project listing is tenant isolated");

  const taskA = await tasks.create(
    { ...scopeA, projectIds: [projectA.id] },
    { divisionId: divA, projectId: projectA.id, title: "Tenant A task", priority: "high", assigneeUserId: userA },
  );
  const visibleTasksA = await tasks.list({ ...scopeA, projectIds: [projectA.id] }, {});
  assert.equal(visibleTasksA.length, 1);
  assert.equal(visibleTasksA[0].id, taskA.id, "task listing is tenant isolated");
  const visibleTasksB = await tasks.list({ ...scopeB, projectIds: [] }, {});
  assert.equal(visibleTasksB.length, 0, "other tenant cannot list the task");
  const foreignUpdate = await tasks.update({ ...scopeB, projectIds: [] }, taskA.id, { status: "done" });
  assert.equal(foreignUpdate, null, "other tenant cannot update the task");
  const completed = await tasks.update({ ...scopeA, projectIds: [projectA.id] }, taskA.id, { status: "done" });
  assert.ok(completed?.completedAt, "completion timestamp is set when task is done");
  await assert.rejects(
    tasks.create({ ...scopeB, projectIds: [] }, {
      divisionId: divB, projectId: projectA.id, title: "Cross-tenant project link", priority: "normal",
    }),
    /task_project_must_match_tenant_and_division/,
  );
  await assert.rejects(
    tasks.create({ ...scopeA, projectIds: [projectA.id] }, {
      divisionId: divA, title: "Foreign assignee", priority: "normal", assigneeUserId: userB,
    }),
    /task_assignee_must_be_active_tenant_member/,
  );
  process.stdout.write("Operational PostgreSQL checks passed: project/task persistence, tenant isolation, assignment validation and task completion.\\n");
} finally {
  await db?.close();
  await pool?.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
}
