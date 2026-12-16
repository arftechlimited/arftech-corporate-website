import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { runMigrations } from "../dist/database/migration-runner.js";

const { Pool } = pg;
const baseUrl = new URL(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: baseUrl.toString() });
const databaseName = `activation_backfill_${randomUUID().replaceAll("-", "")}`;
const workDir = await mkdtemp(join(tmpdir(), "arftech-activation-backfill-"));
const preMigrationDir = join(workDir, "before-0069");
const activationMigrationDir = join(workDir, "only-0069");
let pool;

try {
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  baseUrl.pathname = `/${databaseName}`;
  pool = new Pool({ connectionString: baseUrl.toString(), max: 4 });
  // DROP DATABASE ... WITH (FORCE) can emit 57P01 for idle pooled clients during teardown.
  // Handle that expected shutdown event, while still surfacing unexpected pool errors.
  pool.on("error", (error) => {
    if (error.code !== "57P01") {
      process.stderr.write(`Unexpected activation backfill pool error: ${error.message}\\n`);
    }
  });

  await mkdir(preMigrationDir);
  await mkdir(activationMigrationDir);
  const sourceMigrationDir = join(process.cwd(), "migrations");
  const migrationFiles = (await readdir(sourceMigrationDir))
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name))
    .sort();
  assert.ok(migrationFiles.includes("0069_digital_service_activation_approvals.sql"));
  for (const name of migrationFiles) {
    if (name !== "0069_digital_service_activation_approvals.sql") {
      await copyFile(join(sourceMigrationDir, name), join(preMigrationDir, name));
    }
  }
  await copyFile(
    join(sourceMigrationDir, "0069_digital_service_activation_approvals.sql"),
    join(activationMigrationDir, "0069_digital_service_activation_approvals.sql"),
  );

  const before = await runMigrations(pool, { directory: preMigrationDir });
  assert.equal(before.applied.length, migrationFiles.length - 1,
    "all schema migrations except activation backfill are applied");

  const organisationId = randomUUID();
  const requesterId = randomUUID();
  const requesterSubject = `legacy-super-admin-${randomUUID()}`;
  await pool.query(
    `INSERT INTO organisations (id, legal_name, slug, status)
     VALUES ($1, 'ARFTECH LIMITED migration fixture', 'arftech-limited', 'active')`,
    [organisationId],
  );
  await pool.query(
    `INSERT INTO platform_users
       (id, identity_provider, identity_subject, display_name, email, is_active)
     VALUES ($1, 'fixture', $2, 'Legacy Super Admin', $3, true)`,
    [requesterId, requesterSubject, `${requesterId}@example.test`],
  );
  await pool.query(
    `INSERT INTO user_roles (id, user_id, role)
     VALUES ($1, $2, 'super_admin')`,
    [randomUUID(), requesterId],
  );
  await pool.query(
    `INSERT INTO organisation_memberships
       (organisation_id, user_id, membership_status, joined_at)
     VALUES ($1, $2, 'active', now())`,
    [organisationId, requesterId],
  );

  await pool.query(
    `UPDATE digital_service_categories
     SET status = 'approved', markup_percent = 5
     WHERE category_code = 'DATA'`,
  );
  const fixtureServices = [
    ['MTN_DATA', 'MTN data'],
    ['AIRTEL_DATA', 'Airtel data'],
    ['GLO_DATA', 'Glo data'],
    ['NINE_MOBILE_DATA', '9mobile data'],
  ];
  for (const [serviceCode] of fixtureServices) {
    const updated = await pool.query(
      `UPDATE digital_service_catalog
       SET provider_code = 'arewa',
           provider_readiness_status = 'verified',
           provider_readiness_verified_by = 'fixture-provider-reviewer',
           provider_readiness_verified_at = now(),
           status = 'pending',
           activation_proposed_by = $2,
           activation_proposed_at = now(),
           activation_approved_by = NULL,
           activation_approved_at = NULL
       WHERE service_code = $1`,
      [serviceCode, requesterSubject],
    );
    assert.equal(updated.rowCount, 1, `fixture service ${serviceCode} exists`);
  }

  const migrated = await runMigrations(pool, { directory: activationMigrationDir });
  assert.deepEqual(migrated.applied, ["0069_digital_service_activation_approvals.sql"]);

  const approvals = await pool.query(
    `SELECT a.resource_id, a.requested_by_user_id, a.status, a.organisation_id,
            count(*) OVER (PARTITION BY a.resource_id)::int AS duplicates
     FROM approvals a
     WHERE a.organisation_id = $1
       AND a.resource_type = 'digital_service_activation'
       AND a.approval_type = 'digital_service_activation'
     ORDER BY a.resource_id`,
    [organisationId],
  );
  assert.deepEqual(approvals.rows.map((row) => row.resource_id),
    fixtureServices.map(([code]) => code).sort());
  for (const approval of approvals.rows) {
    assert.equal(approval.requested_by_user_id, requesterId, "legacy requester is preserved");
    assert.equal(approval.status, "pending", "backfilled approval remains pending");
    assert.equal(approval.duplicates, 1, "one pending approval per service");
  }

  const stages = await pool.query(
    `SELECT a.resource_id, s.approver_roles, s.stage_number
     FROM approvals a
     JOIN approval_stages s
       ON s.organisation_id = a.organisation_id AND s.approval_id = a.id
     WHERE a.organisation_id = $1
       AND a.resource_type = 'digital_service_activation'
     ORDER BY a.resource_id`,
    [organisationId],
  );
  assert.equal(stages.rowCount, 4, "each activation approval has one stage");
  for (const stage of stages.rows) {
    assert.deepEqual(stage.approver_roles, ["super_admin"]);
    assert.equal(stage.stage_number, 1);
  }

  const history = await pool.query(
    `SELECT count(*)::int AS count
     FROM approval_history h
     JOIN approvals a ON a.id = h.approval_id
     WHERE a.organisation_id = $1
       AND h.event_type = 'submitted'`,
    [organisationId],
  );
  assert.equal(history.rows[0].count, 4, "each backfill has a submitted history event");

  const audit = await pool.query(
    `SELECT count(*)::int AS count
     FROM audit_events
     WHERE organisation_id = $1
       AND action = 'approval.submitted'
       AND resource_type = 'digital_service_activation'`,
    [organisationId],
  );
  assert.equal(audit.rows[0].count, 4, "each backfill has an audit event");

  const serviceStates = await pool.query(
    `SELECT service_code, status, activation_approved_at
     FROM digital_service_catalog
     WHERE service_code = ANY($1::text[])
     ORDER BY service_code`,
    [fixtureServices.map(([code]) => code)],
  );
  assert.equal(serviceStates.rowCount, 4);
  for (const service of serviceStates.rows) {
    assert.equal(service.status, "pending", "migration does not activate the service");
    assert.equal(service.activation_approved_at, null);
  }

  const repeat = await runMigrations(pool, { directory: activationMigrationDir });
  assert.deepEqual(repeat.applied, [], "re-running the migration is a no-op");
  const afterRepeat = await pool.query(
    `SELECT count(*)::int AS count FROM approvals
     WHERE organisation_id = $1
       AND resource_type = 'digital_service_activation'
       AND status = 'pending'`,
    [organisationId],
  );
  assert.equal(afterRepeat.rows[0].count, 4, "repeat execution does not duplicate approvals");

  process.stdout.write(
    "Legacy DATA activation backfill integration checks passed: four Super Admin-submitted proposals preserved, Super Admin approval stages assigned, history/audit recorded, services remain pending, repeat is idempotent.\\n",
  );
} finally {
  if (pool) await pool.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
  await rm(workDir, { recursive: true, force: true });
}
