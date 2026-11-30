import { randomUUID } from "node:crypto";

export interface BootstrapTransaction {
  query<Row = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface BootstrapDatabase {
  transaction<T>(work: (tx: BootstrapTransaction) => Promise<T>): Promise<T>;
}

/**
 * One-time, closed-world bootstrap for the initial ARFTECH Super Admin.
 * It only runs after a verified Google OIDC identity is received. The first
 * successful transaction creates the sole organisation and sole user/role.
 * Any pre-existing organisation or user permanently closes this path.
 */
export class FirstAdminBootstrap {
  constructor(private readonly db: BootstrapDatabase) {}

  async provision(input: {
    identityProvider: string;
    identitySubject: string;
    email: string;
    emailVerified: boolean;
    displayName: string;
  }): Promise<boolean> {
    const allowedEmail = "arftechlimited@gmail.com";
    const email = input.email.trim().toLowerCase();
    if (!input.emailVerified ||
        email !== allowedEmail ||
        !input.identityProvider ||
        input.identityProvider.length > 160 ||
        !input.identitySubject ||
        input.identitySubject.length > 255 ||
        !input.displayName.trim()) {
      return false;
    }

    return this.db.transaction(async (tx) => {
      // Serialize simultaneous first-login attempts across all app instances.
      await tx.query("SELECT pg_advisory_xact_lock(781204, 19860115)");

      const existing = await tx.query<{ organisations: number; users: number }>(
        `SELECT
           (SELECT count(*)::int FROM organisations) AS organisations,
           (SELECT count(*)::int FROM platform_users) AS users`,
      );
      const counts = existing.rows[0];
      if (!counts || Number(counts.organisations) !== 0 || Number(counts.users) !== 0) {
        return false;
      }

      const organisationId = randomUUID();
      const userId = randomUUID();
      const now = new Date().toISOString();

      await tx.query(
        `INSERT INTO organisations (id, legal_name, slug, status)
         VALUES ($1::uuid, 'ARFTECH LIMITED', 'arftech-limited', 'active')`,
        [organisationId],
      );
      await tx.query(
        `INSERT INTO platform_users
           (id, identity_provider, identity_subject, display_name, email, is_active)
         VALUES ($1::uuid, $2, $3, $4, $5, true)`,
        [userId, input.identityProvider, input.identitySubject, input.displayName.trim().slice(0, 160), email],
      );
      await tx.query(
        `INSERT INTO organisation_memberships
           (organisation_id, user_id, membership_status, joined_at)
         VALUES ($1::uuid, $2::uuid, 'active', $3::timestamptz)`,
        [organisationId, userId, now],
      );
      await tx.query(
        `INSERT INTO user_roles (id, user_id, role, division_id)
         VALUES ($1::uuid, $2::uuid, 'super_admin', NULL)`,
        [randomUUID(), userId],
      );
      return true;
    });
  }
}
