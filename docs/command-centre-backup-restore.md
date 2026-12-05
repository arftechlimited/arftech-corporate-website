# Command Centre PostgreSQL backup and restore runbook

This is an operator procedure, not an automated backup service. The official ARFTECH Command Centre uses a production Neon PostgreSQL project and its default `production` branch. Never treat a historical snapshot as a current pre-migration backup. Do not create paid database resources or run production migrations without explicit approval.

## Current production backup position

The production branch was verified read-only on 2026-12-04. Its migration history was recorded through `0045_product_stock_quantity.sql`. The known snapshot `arftech-production-before-schema-migrations-2026-11-30` is dated 2026-11-30; it is historical and is **not** evidence of a fresh backup for a later migration. No fresh 2026-12-04 backup or restore drill is attested by this runbook. Before any production migration, an operator must obtain and independently validate a current backup using the steps below.

## Before production migrations

1. Confirm provider, region, PostgreSQL major version, retention, RPO and RTO for the official production branch.
2. Enable managed backups/PITR where available and verify the retention window.
3. Take a fresh logical backup using a compatible `pg_dump` client. Use a protected credential source; never put credentials in shell history, process listings, this repository or logs.
4. Store the backup encrypted, access-controlled and outside the repository and source database.
5. Record backup timestamp, database identifier, server version, backup object location and SHA-256 checksum in the approved operations record. Do not record secrets.
6. Validate that the archive can be listed. A successful dump alone does not prove recoverability.

Example, from a secured operator workstation:

```sh
umask 077
pg_dump --format=custom --no-owner --no-acl --file "$BACKUP_FILE" "$DATABASE_URL"
sha256sum "$BACKUP_FILE"
pg_restore --list "$BACKUP_FILE" >/dev/null
```

For business-critical workloads, use provider-native snapshots/PITR as the primary recovery mechanism and retain a logical export as an additional portability layer.

## Restore drill — disposable target only

1. Use an isolated, empty, non-production PostgreSQL database. Never use the production database as a restore test target.
2. Restore without production owners or grants:

```sh
pg_restore --exit-on-error --no-owner --no-acl --dbname "$RESTORE_TEST_DATABASE_URL" "$BACKUP_FILE"
```

3. Verify core tenant, project, finance, HR, partnership, contract and audit tables, and compare row counts/integrity with the backup inventory.
4. Run repository integration tests, tenant-isolation checks and authorization-negative cases against the restored target.
5. Record start/end times, failures, validation results and measured recovery time. Remove the disposable database and temporary files securely after the drill.
6. A restore drill succeeds only when application reads and integrity checks pass, not merely when `pg_restore` exits successfully.

## Migration execution gate

Run the CLI from `command-centre/api` after reviewing the target and backup:

```sh
npm run build
MIGRATIONS_ALLOW_APPLY=true npm run db:migrate
```

Production requires all acknowledgements:

```sh
NODE_ENV=production MIGRATIONS_ALLOW_APPLY=true \
MIGRATIONS_BACKUP_CONFIRMED=true MIGRATIONS_ALLOW_PRODUCTION=true \
npm run db:migrate
```

The backup flag is an operator attestation only. The CLI does not inspect a backup provider, validate backup freshness or prove restore capability. Do not set it until a fresh backup has been independently validated. Advisory locks and checksums protect migration execution; they do not replace backups.

## Recovery principles

- Prefer restoring to a new database and validating it before changing application connection settings.
- Never test destructive restore flags against production.
- Do not automatically reverse schema migrations. Prefer a reviewed forward-fix unless a tested recovery plan explicitly requires point-in-time restore.
- Before reopening access, verify application health, tenant isolation, audit continuity and critical workflows.
