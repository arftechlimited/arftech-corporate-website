import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";

const LOCK_NAMESPACE = 781_204;
const LOCK_KEY = 19_860_114;

export interface MigrationRunOptions {
  directory: string;
  environment?: string;
  backupConfirmed?: boolean;
  allowProduction?: boolean;
}

export interface MigrationRunResult {
  applied: string[];
  alreadyApplied: string[];
}


// These aliases preserve historical production filenames without rewriting
// schema_migrations. Each pinned checksum must match BOTH the recorded legacy
// row and the current migration file before the runner skips that file.
export const LEGACY_MIGRATION_ALIASES: Record<string, { legacyName: string; checksum: string }> = {
  "0044_crm_support_communications.sql": {
    legacyName: "0043_crm_support_communications.sql",
    checksum: "618b76c939812d4cc0debe0a596dc2bd92bd96df24ecb6a5bf29114cf1f6045f",
  },
  "0045_crm_support_feedback.sql": {
    legacyName: "0044_crm_support_feedback.sql",
    checksum: "da860f942bf39bd6e94ec4accc0479894f0e050682ce0b7df0e0413b731cd9b4",
  },
  "0046_product_stock_quantity.sql": {
    legacyName: "0045_product_stock_quantity.sql",
    checksum: "1778596160c419859d3eaa4b072998204ddd34ff59b2a1d353a735dbe52bb5b4",
  },
  "0047_digital_service_pricing.sql": {
    legacyName: "0046_digital_service_pricing.sql",
    checksum: "9efa499af49d2937c886250feed808bee2d47cbff904138eb98b1aab384ea1c2",
  },
  "0048_catalogue_stock_reservations.sql": {
    legacyName: "0047_catalogue_stock_reservations.sql",
    checksum: "0944ab999e85697be717424b63e779481c30b9515f2ef41053fd9f4db6cf4d6a",
  },
};

export function isLegacyMigrationApplied(
  name: string,
  checksum: string,
  known: ReadonlyMap<string, string>,
): boolean {
  const alias = LEGACY_MIGRATION_ALIASES[name];
  if (!alias) return false;
  const recordedLegacyChecksum = known.get(alias.legacyName);
  if (!recordedLegacyChecksum) return false;
  if (recordedLegacyChecksum !== alias.checksum || checksum !== alias.checksum) {
    throw new Error(`Legacy migration alias checksum mismatch: ${name} (recorded as ${alias.legacyName})`);
  }
  return true;
}

interface AppliedMigration {
  name: string;
  checksum: string;
}

const HISTORICAL_APPROVAL_POLICIES_CHECKSUM =
  "6d2566c4cee17cb4b43394f5900266e8785460b9c5debcfe46c6d4ccf12aeeb8";

const HISTORICAL_APPROVAL_STAGES_CHECKSUM =
  "de095a0613a97051089e62fdfbd8ef72fa0d77370e73f7f54e1ba641146cef51";

async function isHistoricalApprovalStagesSchemaPresent(client: PoolClient): Promise<boolean> {
  const result = await client.query<{
    matching_columns: number;
    matching_indexes: number;
    matching_constraints: number;
  }>(`
    WITH expected_columns(table_name, column_name, data_type, is_nullable) AS (
      VALUES
        ('approval_policy_stages', 'id', 'uuid', 'NO'),
        ('approval_policy_stages', 'organisation_id', 'uuid', 'NO'),
        ('approval_policy_stages', 'approval_type', 'text', 'NO'),
        ('approval_policy_stages', 'stage_number', 'integer', 'NO'),
        ('approval_policy_stages', 'approver_roles', 'ARRAY', 'NO'),
        ('approval_policy_stages', 'assigned_to_user_id', 'uuid', 'YES'),
        ('approval_stages', 'id', 'uuid', 'NO'),
        ('approval_stages', 'organisation_id', 'uuid', 'NO'),
        ('approval_stages', 'approval_id', 'uuid', 'NO'),
        ('approval_stages', 'stage_number', 'integer', 'NO'),
        ('approval_stages', 'approver_roles', 'ARRAY', 'NO'),
        ('approval_stages', 'assigned_to_user_id', 'uuid', 'YES'),
        ('approval_stages', 'decision', 'text', 'YES'),
        ('approval_stages', 'note', 'text', 'YES'),
        ('approval_stages', 'decided_by_user_id', 'uuid', 'YES'),
        ('approval_stages', 'decided_at', 'timestamp with time zone', 'YES')
    )
    SELECT
      (SELECT count(*)::int
       FROM information_schema.columns actual
       JOIN expected_columns expected
         ON expected.table_name = actual.table_name
        AND expected.column_name = actual.column_name
        AND expected.data_type = actual.data_type
        AND expected.is_nullable = actual.is_nullable
       WHERE actual.table_schema = 'public') AS matching_columns,
      (SELECT count(*)::int
       FROM pg_indexes
       WHERE schemaname = 'public'
         AND (
           (tablename = 'approval_policy_stages' AND indexname = ANY($1::text[])) OR
           (tablename = 'approval_stages' AND indexname = ANY($2::text[]))
         )) AS matching_indexes,
      (SELECT count(*)::int
       FROM pg_constraint
       WHERE connamespace = 'public'::regnamespace
         AND conname = ANY($3::text[])) AS matching_constraints
  `, [
    [
      "approval_policy_stages_pkey",
      "approval_policy_stages_organisation_id_approval_type_stage__key",
    ],
    [
      "approval_stages_pkey",
      "approval_stages_organisation_id_approval_id_stage_number_key",
      "idx_approval_stages_current",
    ],
    [
      "approval_policy_stages_pkey",
      "approval_policy_stages_organisation_id_approval_type_stage__key",
      "approval_policy_stages_stage_number_check",
      "approval_policy_stages_approver_roles_check",
      "approval_policy_stages_organisation_id_approval_type_fkey",
      "approval_policy_stages_organisation_id_assigned_to_user_id_fkey",
      "approval_stages_pkey",
      "approval_stages_organisation_id_approval_id_stage_number_key",
      "approval_stages_stage_number_check",
      "approval_stages_approver_roles_check",
      "approval_stages_decision_check",
      "approval_stages_check",
      "approval_stages_approval_id_organisation_id_fkey",
      "approval_stages_organisation_id_assigned_to_user_id_fkey",
      "approval_stages_organisation_id_decided_by_user_id_fkey",
    ],
  ]);

  const schema = result.rows[0];
  return Boolean(
    schema &&
    schema.matching_columns === 16 &&
    schema.matching_indexes === 5 &&
    schema.matching_constraints === 15
  );
}

async function isHistoricalApprovalPoliciesSchemaPresent(client: PoolClient): Promise<boolean> {
  const result = await client.query<{
    matching_columns: number;
    matching_indexes: number;
    matching_constraints: number;
  }>(`
    WITH expected_columns(column_name, data_type, is_nullable) AS (
      VALUES
        ('id', 'uuid', 'NO'),
        ('organisation_id', 'uuid', 'NO'),
        ('approval_type', 'text', 'NO'),
        ('approver_roles', 'ARRAY', 'NO'),
        ('escalation_hours', 'integer', 'NO'),
        ('active', 'boolean', 'NO'),
        ('created_by_user_id', 'uuid', 'NO'),
        ('updated_by_user_id', 'uuid', 'NO'),
        ('created_at', 'timestamp with time zone', 'NO'),
        ('updated_at', 'timestamp with time zone', 'NO')
    )
    SELECT
      (SELECT count(*)::int
       FROM information_schema.columns actual
       JOIN expected_columns expected
         ON expected.column_name = actual.column_name
        AND expected.data_type = actual.data_type
        AND expected.is_nullable = actual.is_nullable
       WHERE actual.table_schema = 'public'
         AND actual.table_name = 'approval_policies') AS matching_columns,
      (SELECT count(*)::int
       FROM pg_indexes
       WHERE schemaname = 'public'
         AND tablename = 'approval_policies'
         AND indexname = ANY($1::text[])) AS matching_indexes,
      (SELECT count(*)::int
       FROM pg_constraint
       WHERE conrelid = to_regclass('public.approval_policies')
         AND conname = ANY($2::text[])) AS matching_constraints
  `, [
    [
      "approval_policies_pkey",
      "approval_policies_organisation_id_approval_type_key",
      "idx_approval_policies_org_active",
    ],
    [
      "approval_policies_approval_type_check",
      "approval_policies_approver_roles_check",
      "approval_policies_escalation_hours_check",
      "approval_policies_pkey",
      "approval_policies_organisation_id_approval_type_key",
      "approval_policies_organisation_id_fkey",
      "approval_policies_organisation_id_created_by_user_id_fkey",
      "approval_policies_organisation_id_updated_by_user_id_fkey",
    ],
  ]);

  const schema = result.rows[0];
  return Boolean(
    schema &&
    schema.matching_columns === 10 &&
    schema.matching_indexes === 3 &&
    schema.matching_constraints === 8
  );
}

const HISTORICAL_APPROVAL_FINANCIAL_LIMITS_CHECKSUM =
  "071bc5ae5bda3df6871c335f2a9b5cdf60135bd8395508053e5e9b5e66d45f6b";

async function isHistoricalApprovalFinancialLimitsSchemaPresent(client: PoolClient): Promise<boolean> {
  const result = await client.query<{
    matching_columns: number;
    matching_constraints: number;
    matching_indexes: number;
  }>(`
    WITH expected_columns(table_name, column_name, data_type, is_nullable) AS (
      VALUES
        ('approvals', 'amount', 'numeric', 'YES'),
        ('approvals', 'currency', 'character', 'YES'),
        ('approval_policy_financial_limits', 'id', 'uuid', 'NO'),
        ('approval_policy_financial_limits', 'organisation_id', 'uuid', 'NO'),
        ('approval_policy_financial_limits', 'approval_type', 'text', 'NO'),
        ('approval_policy_financial_limits', 'currency', 'character', 'NO'),
        ('approval_policy_financial_limits', 'max_amount', 'numeric', 'NO'),
        ('approval_policy_financial_limits', 'required_roles', 'ARRAY', 'NO'),
        ('approval_policy_financial_limits', 'created_by_user_id', 'uuid', 'NO'),
        ('approval_policy_financial_limits', 'updated_by_user_id', 'uuid', 'NO'),
        ('approval_policy_financial_limits', 'created_at', 'timestamp with time zone', 'NO'),
        ('approval_policy_financial_limits', 'updated_at', 'timestamp with time zone', 'NO')
    )
    SELECT
      (SELECT count(*)::int
       FROM information_schema.columns actual
       JOIN expected_columns expected
         ON expected.table_name = actual.table_name
        AND expected.column_name = actual.column_name
        AND expected.data_type = actual.data_type
        AND expected.is_nullable = actual.is_nullable
       WHERE actual.table_schema = 'public'
         AND (actual.table_name = 'approvals' OR actual.table_name = 'approval_policy_financial_limits')
         AND (actual.column_name IN ('amount', 'currency') OR actual.table_name = 'approval_policy_financial_limits')
         AND (actual.column_name <> 'amount' OR (actual.numeric_precision = 20 AND actual.numeric_scale = 2))
         AND (actual.column_name <> 'max_amount' OR (actual.numeric_precision = 20 AND actual.numeric_scale = 2))
         AND (actual.column_name <> 'currency' OR actual.character_maximum_length = 3)
      ) AS matching_columns,
      (SELECT count(*)::int
       FROM pg_constraint
       WHERE connamespace = 'public'::regnamespace
         AND conname = ANY($1::text[])
         AND (
           conrelid = 'public.approvals'::regclass OR
           conrelid = 'public.approval_policy_financial_limits'::regclass
         )) AS matching_constraints,
      (SELECT count(*)::int
       FROM pg_indexes
       WHERE schemaname = 'public'
         AND tablename = 'approval_policy_financial_limits'
         AND indexname = ANY($2::text[])) AS matching_indexes
  `, [
    [
      "ck_approvals_amount_currency_pair",
      "ck_approvals_amount_positive",
      "ck_approvals_currency_code",
      "approval_policy_financial_lim_organisation_id_approval_typ_fkey",
      "approval_policy_financial_lim_organisation_id_created_by_u_fkey",
      "approval_policy_financial_lim_organisation_id_updated_by_u_fkey",
      "approval_policy_financial_lim_organisation_id_approval_type_key",
      "approval_policy_financial_limits_currency_check",
      "approval_policy_financial_limits_max_amount_check",
      "approval_policy_financial_limits_required_roles_check",
      "approval_policy_financial_limits_pkey",
    ],
    [
      "approval_policy_financial_lim_organisation_id_approval_type_key",
      "approval_policy_financial_limits_pkey",
      "idx_approval_policy_financial_limits_org",
    ],
  ]);
  const schema = result.rows[0];
  return Boolean(
    schema &&
    schema.matching_columns === 12 &&
    schema.matching_constraints === 11 &&
    schema.matching_indexes === 3
  );
}

const HISTORICAL_APPROVAL_FINANCIAL_TIERS_CHECKSUM =
  "d703d73e29225cfc8d7b881fc12eff9bbff2174a30921f7d363e8cf5ad0cfd98";

const HISTORICAL_APPROVAL_ESCALATION_NOTIFICATIONS_CHECKSUM =
  "ecee5ffe678524f63484baf82e98b4cf8cb28cb9cb853bc4b3cfcf4d3b41fb8d";

async function isHistoricalApprovalEscalationNotificationsSchemaPresent(client: PoolClient): Promise<boolean> {
  const result = await client.query<{
    matching_constraints: number;
    matching_comment: boolean;
  }>(`
    SELECT
      (SELECT count(*)::int
       FROM pg_constraint c
       WHERE c.contype = 'c'
         AND (
           (c.conrelid = 'public.approval_history'::regclass
             AND c.conname = 'approval_history_event_type_check'
             AND pg_get_constraintdef(c.oid) =
               'CHECK ((event_type = ANY (ARRAY[''submitted''::text, ''approved''::text, ''rejected''::text, ''cancelled''::text, ''stage_approved''::text, ''escalated''::text])))')
           OR
           (c.conrelid = 'public.user_notifications'::regclass
             AND c.conname = 'user_notifications_event_type_check'
             AND pg_get_constraintdef(c.oid) =
               'CHECK ((event_type = ANY (ARRAY[''crm_follow_up_due''::text, ''crm_assignment''::text, ''task_assignment''::text, ''approval_requested''::text, ''approval_decided''::text, ''approval_escalated''::text, ''project_update''::text, ''system_notice''::text])))')
           OR
           (c.conrelid = 'public.notification_preferences'::regclass
             AND c.conname = 'notification_preferences_event_type_check'
             AND pg_get_constraintdef(c.oid) =
               'CHECK ((event_type = ANY (ARRAY[''crm_follow_up_due''::text, ''crm_assignment''::text, ''task_assignment''::text, ''approval_requested''::text, ''approval_decided''::text, ''approval_escalated''::text, ''project_update''::text, ''system_notice''::text])))')
         )) AS matching_constraints,
      (SELECT col_description('public.approval_history'::regclass, a.attnum) =
        'Includes escalated: a stage exceeded its policy window and escalation notifications were created; no decision is implied.'
       FROM pg_attribute a
       WHERE a.attrelid = 'public.approval_history'::regclass
         AND a.attname = 'event_type'
         AND NOT a.attisdropped) AS matching_comment
  `);
  const schema = result.rows[0];
  return Boolean(schema && schema.matching_constraints === 3 && schema.matching_comment);
}

async function isHistoricalApprovalFinancialTiersSchemaPresent(client: PoolClient): Promise<boolean> {
  // The historical migration copies legacy limits into tiers and then deletes
  // the legacy rows. Only skip when both tables are already empty and the
  // complete tier schema/comment match the intended post-migration state.
  if (!(await isHistoricalApprovalFinancialLimitsSchemaPresent(client))) return false;
  const result = await client.query<{
    matching_columns: number;
    matching_indexes: number;
    matching_constraints: number;
    legacy_rows: string;
    tier_rows: string;
    table_comment: string | null;
  }>(`
    WITH expected_columns(column_name, data_type, is_nullable) AS (
      VALUES
        ('id', 'uuid', 'NO'),
        ('organisation_id', 'uuid', 'NO'),
        ('approval_type', 'text', 'NO'),
        ('currency', 'character', 'NO'),
        ('tier_number', 'smallint', 'NO'),
        ('max_amount', 'numeric', 'NO'),
        ('required_roles', 'ARRAY', 'NO'),
        ('created_by_user_id', 'uuid', 'NO'),
        ('updated_by_user_id', 'uuid', 'NO'),
        ('created_at', 'timestamp with time zone', 'NO'),
        ('updated_at', 'timestamp with time zone', 'NO')
    )
    SELECT
      (SELECT count(*)::int
       FROM information_schema.columns actual
       JOIN expected_columns expected
         ON expected.column_name = actual.column_name
        AND expected.data_type = actual.data_type
        AND expected.is_nullable = actual.is_nullable
       WHERE actual.table_schema = 'public'
         AND actual.table_name = 'approval_policy_financial_tiers'
         AND (actual.column_name <> 'max_amount' OR
              (actual.numeric_precision = 20 AND actual.numeric_scale = 2))
         AND (actual.column_name <> 'currency' OR actual.character_maximum_length = 3)
         AND (actual.column_name <> 'tier_number' OR actual.numeric_precision = 16)
      ) AS matching_columns,
      (SELECT count(*)::int
       FROM pg_indexes
       WHERE schemaname = 'public'
         AND tablename = 'approval_policy_financial_tiers'
         AND indexname = ANY($1::text[])) AS matching_indexes,
      (SELECT count(*)::int
       FROM pg_constraint
       WHERE conrelid = to_regclass('public.approval_policy_financial_tiers')
         AND conname = ANY($2::text[])) AS matching_constraints,
      (SELECT count(*)::text FROM public.approval_policy_financial_limits) AS legacy_rows,
      (SELECT count(*)::text FROM public.approval_policy_financial_tiers) AS tier_rows,
      obj_description('public.approval_policy_financial_tiers'::regclass, 'pg_class') AS table_comment
  `, [
    [
      "approval_policy_financial_tiers_pkey",
      "approval_policy_financial_tie_organisation_id_approval_type_key",
      "approval_policy_financial_tie_organisation_id_approval_typ_key1",
      "idx_approval_policy_financial_tiers_lookup",
    ],
    [
      "approval_policy_financial_tie_organisation_id_approval_typ_fkey",
      "approval_policy_financial_tie_organisation_id_approval_typ_key1",
      "approval_policy_financial_tie_organisation_id_approval_type_key",
      "approval_policy_financial_tie_organisation_id_created_by_u_fkey",
      "approval_policy_financial_tie_organisation_id_updated_by_u_fkey",
      "approval_policy_financial_tiers_approval_type_not_null",
      "approval_policy_financial_tiers_created_at_not_null",
      "approval_policy_financial_tiers_created_by_user_id_not_null",
      "approval_policy_financial_tiers_currency_check",
      "approval_policy_financial_tiers_currency_not_null",
      "approval_policy_financial_tiers_id_not_null",
      "approval_policy_financial_tiers_max_amount_check",
      "approval_policy_financial_tiers_max_amount_not_null",
      "approval_policy_financial_tiers_organisation_id_not_null",
      "approval_policy_financial_tiers_pkey",
      "approval_policy_financial_tiers_required_roles_check",
      "approval_policy_financial_tiers_required_roles_not_null",
      "approval_policy_financial_tiers_tier_number_check",
      "approval_policy_financial_tiers_tier_number_not_null",
      "approval_policy_financial_tiers_updated_at_not_null",
      "approval_policy_financial_tiers_updated_by_user_id_not_null",
    ],
  ]);
  const schema = result.rows[0];
  return Boolean(
    schema &&
    schema.matching_columns === 11 &&
    schema.matching_indexes === 4 &&
    schema.matching_constraints === 21 &&
    schema.legacy_rows === "0" &&
    schema.tier_rows === "0" &&
    schema.table_comment ===
      "Ordered monetary authority bands. A request uses the first ceiling at or above its amount and requires one listed role."
  );
}

export async function runMigrations(pool: Pick<Pool, "connect">, options: MigrationRunOptions): Promise<MigrationRunResult> {
  if (options.environment === "production" &&
      (!options.backupConfirmed || !options.allowProduction)) {
    throw new Error("Production migrations blocked: confirm a current backup and explicitly allow production migrations");
  }

  const client = await pool.connect();
  const applied: string[] = [];
  const alreadyApplied: string[] = [];
  let locked = false;

  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [LOCK_NAMESPACE, LOCK_KEY]);
    locked = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum char(64) NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const names = (await readdir(options.directory))
      .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name))
      .sort();

    if (names.length === 0) throw new Error("No migration files found");

    const existing = await client.query<AppliedMigration>(
      "SELECT name, checksum FROM schema_migrations ORDER BY name",
    );
    const known = new Map(existing.rows.map((row) => [row.name, row.checksum.trim()]));

    for (const name of names) {
      const sql = await readFile(join(options.directory, name), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = known.get(name);

      if (!previous && isLegacyMigrationApplied(name, checksum, known)) {
        alreadyApplied.push(name);
        continue;
      }

      if (previous) {
        if (previous !== checksum) {
          if (
            name === "0017_approval_policies.sql" &&
            previous === HISTORICAL_APPROVAL_POLICIES_CHECKSUM &&
            await isHistoricalApprovalPoliciesSchemaPresent(client)
          ) {
            alreadyApplied.push(name);
            continue;
          }
          if (
            name === "0018_approval_stages.sql" &&
            previous === HISTORICAL_APPROVAL_STAGES_CHECKSUM &&
            await isHistoricalApprovalStagesSchemaPresent(client)
          ) {
            alreadyApplied.push(name);
            continue;
          }
          if (
            name === "0019_approval_financial_limits.sql" &&
            previous === HISTORICAL_APPROVAL_FINANCIAL_LIMITS_CHECKSUM &&
            await isHistoricalApprovalFinancialLimitsSchemaPresent(client)
          ) {
            alreadyApplied.push(name);
            continue;
          }
          if (
            name === "0020_approval_financial_tiers.sql" &&
            previous === HISTORICAL_APPROVAL_FINANCIAL_TIERS_CHECKSUM &&
            await isHistoricalApprovalFinancialTiersSchemaPresent(client)
          ) {
            alreadyApplied.push(name);
            continue;
          }
          if (
            name === "0021_approval_escalation_notifications.sql" &&
            previous === HISTORICAL_APPROVAL_ESCALATION_NOTIFICATIONS_CHECKSUM &&
            await isHistoricalApprovalEscalationNotificationsSchemaPresent(client)
          ) {
            alreadyApplied.push(name);
            continue;
          }
          throw new Error(`Migration checksum mismatch: ${name}`);
        }
        alreadyApplied.push(name);
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)",
          [name, checksum],
        );
        await client.query("COMMIT");
        applied.push(name);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    return { applied, alreadyApplied };
  } finally {
    if (locked) {
      try { await client.query("SELECT pg_advisory_unlock($1, $2)", [LOCK_NAMESPACE, LOCK_KEY]); }
      catch { /* connection release drops session lock */ }
    }
    client.release();
  }
}
