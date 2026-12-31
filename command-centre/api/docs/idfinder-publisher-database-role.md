# ID Finder publisher database role

This is a separate database login for the Command Centre's signed ID Finder tariff publisher. It is not the general Command Centre role, the Store checkout role, or a staff/customer application role.

## Runtime configuration

Set `IDFINDER_DATABASE_URL` only after creating and validating a dedicated login role in the Command Centre database. Its username must differ from `DATABASE_URL`; application startup rejects a shared username. The publisher does not fall back to `DATABASE_URL` when this value is absent. Set `IDFINDER_PGPOOL_MAX=1`  for a single low-concurrency pool.

Do not put a password in source control, migration files, deployment logs, or this document. Store the connection string only in the Command Centre's protected runtime secret manager.

## Owner-run role setup

Run as the database owner/administrator after migrations 0088–0091 have been applied. Generate a unique password in the secret manager and substitute it only in the secure database administration session:

```sql
CREATE ROLE idfinder_pricing_publisher LOGIN PASSWORD '<generated-secret>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

REVOKE ALL ON TABLE public.idfinder_tariff_operations FROM PUBLIC;
REVOKE ALL ON TABLE public.idfinder_tariff_snapshot_sequence FROM PUBLIC;
GRANT CONNECT ON DATABASE neondb TO idfinder_pricing_publisher;
GRANT USAGE ON SCHEMA public TO idfinder_pricing_publisher;
GRANT SELECT ON TABLE public.idfinder_tariff_operations TO idfinder_pricing_publisher;
GRANT SELECT, UPDATE ON TABLE public.idfinder_tariff_snapshot_sequence TO idfinder_pricing_publisher;
```

If the database is not named `neondb`, use the actual Command Centre database name in the `GRANT CONNECT` statement. Do not grant membership in any other role. Do not grant INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER, schema CREATE, or access to wallet, customer, Store, staff, or audit tables. The role must not own either ID Finder table.

## Verification (run as database owner)

```sql
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
FROM pg_roles WHERE rolname = 'idfinder_pricing_publisher';

SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('idfinder_tariff_operations', 'idfinder_tariff_snapshot_sequence')
  AND grantee = 'idfinder_pricing_publisher'
ORDER BY table_name, privilege_type;

SELECT c.relname, pg_get_userbyid(c.relowner) AS owner
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('idfinder_tariff_operations', 'idfinder_tariff_snapshot_sequence');
```

Expected table privileges are exactly SELECT on `idfinder_tariff_operations` and SELECT plus UPDATE on `idfinder_tariff_snapshot_sequence`. Migration `0091` makes tariff-row INSERT/UPDATE/DELETE operations acquire the same sequence-row lock used by the publisher and clear the cached signed snapshot in the same transaction. Its invalidation trigger is a `SECURITY DEFINER` function with a fixed `pg_catalog, public` search path, allowing the migration owner to perform only the required sequence-row invalidation without granting sequence UPDATE to every tariff approver. Keep the function owned by the trusted migration/database owner; do not transfer ownership to the publisher login. The publisher acquires that lock before reading tariff rows. This serializes approval changes and publication: a change committed before publication is read by the publisher; a change committed after publication invalidates the cached snapshot before that change commits. The role must have all four elevated-role flags false and must not own either table. Test the connection with this login using read-only checks, then verify a transaction can lock the sequence row and update only that row. Do not enable the feed until all checks pass.

## Rollback

Remove `IDFINDER_DATABASE_URL` from the Command Centre runtime to make the endpoint fail closed, then revoke the three table privileges and CONNECT. Do not drop the role until the connection is confirmed unused. This document authorizes no production role creation, grant, secret change, migration, or deployment by itself.
