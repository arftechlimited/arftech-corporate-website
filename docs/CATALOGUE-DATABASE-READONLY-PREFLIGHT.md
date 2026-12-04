# Catalogue database read-only verification

This runbook is a preflight for PR #32. It does not apply migrations or modify data.

## Important boundary

Run these checks only against the PostgreSQL database configured for the ARFTECH Command Centre API. Do not use the customer wallet API's `DATABASE_URL`. Do not print, paste, or share connection strings, passwords, or secret environment values.

The Command Centre migration runner uses `schema_migrations(name, checksum, applied_at)`. It creates that table when migrations are run, so its absence during this read-only check means migration history is not yet available in that database; it does not authorize running migrations.

## 1. Confirm database identity and catalogue prerequisites

Run in a read-only SQL session:

```sql
SELECT
  current_database() AS database_name,
  current_user AS database_role,
  current_schema() AS current_schema,
  to_regclass('public.organisations') AS organisations_table,
  to_regclass('public.organisation_memberships') AS organisation_memberships_table,
  to_regclass('public.catalogue_products') AS catalogue_products_table,
  to_regclass('public.schema_migrations') AS schema_migrations_table;
```

Stop if the database identity is not the expected Command Centre database, or if the required prerequisite tables are absent. Do not infer that this is the correct database merely because it is PostgreSQL.

## 2. Inspect the migration record (only if schema_migrations exists)

```sql
SELECT name, checksum, applied_at
FROM public.schema_migrations
WHERE name IN (
  '0026_product_catalog.sql',
  '0027_catalogue_general_products_category.sql'
)
ORDER BY name;
```

Expected before PR #32 is applied: migration 0026 should have a recorded row; migration 0027 should not. Compare the recorded 0026 checksum with the SHA-256 of the exact checked-in file from the reviewed `main` commit. A missing row or checksum mismatch is a stop condition; investigate rather than rerunning or editing migration history.

The migration runner only recognizes filenames matching `NNNN_name.sql`; PR #32's filename follows that convention.

## 3. Inspect the existing category constraint

```sql
SELECT
  c.conname AS constraint_name,
  pg_get_constraintdef(c.oid) AS constraint_definition,
  c.convalidated AS is_validated
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public'
  AND t.relname = 'catalogue_products'
  AND c.contype = 'c'
ORDER BY c.conname;
```

Before PR #32 is applied, confirm the category check permits the four values in migration 0026. The API currently also accepts `General Products & Supplies`, which is the mismatch PR #32 corrects.

## 4. Read-only data sanity check

```sql
SELECT category, count(*) AS product_count
FROM public.catalogue_products
GROUP BY category
ORDER BY category;
```

This reports counts only; it does not expose customer data or modify catalogue rows.

## 5. Approval gate

Do not execute migration 0027 until all of the following are true:

- The target is positively identified as the Command Centre catalogue database.
- Migration 0026 is recorded and its checksum matches the reviewed source file.
- The current category constraint and existing category values have been inspected.
- A current, restorable backup is confirmed by the database owner.
- The migration has been reviewed and approved for the intended maintenance window.

After approval, use the protected migration CLI. Production execution requires `MIGRATIONS_ALLOW_APPLY=true`, `MIGRATIONS_BACKUP_CONFIRMED=true`, and `MIGRATIONS_ALLOW_PRODUCTION=true` with `NODE_ENV=production`. Never place these values or the database URL in source control or chat.

No migration, write query, deploy, or payment action is performed by this runbook.
