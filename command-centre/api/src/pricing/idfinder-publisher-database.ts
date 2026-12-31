import { createDatabaseFromEnvironment, type PostgresDatabase } from "../database/postgres-database.js";

export function createIdFinderPublisherDatabase(
  env: NodeJS.ProcessEnv = process.env,
): PostgresDatabase | undefined {
  const dedicatedUrl = env.IDFINDER_DATABASE_URL?.trim();
  if (!dedicatedUrl) return undefined;

  let dedicated: URL;
  try {
    dedicated = new URL(dedicatedUrl);
  } catch {
    throw new Error("invalid_idfinder_database_url");
  }
  if (dedicated.protocol !== "postgres:" && dedicated.protocol !== "postgresql:") {
    throw new Error("idfinder_database_url_must_use_postgres_protocol");
  }

  const primaryUrl = env.DATABASE_URL?.trim();
  if (primaryUrl) {
    let primary: URL;
    try {
      primary = new URL(primaryUrl);
    } catch {
      throw new Error("invalid_database_url");
    }
    if (decodeURIComponent(dedicated.username) === decodeURIComponent(primary.username)) {
      throw new Error("idfinder_database_role_must_be_dedicated");
    }
  }

  return createDatabaseFromEnvironment({
    ...env,
    DATABASE_URL: dedicatedUrl,
    PGPOOL_MAX: env.IDFINDER_PGPOOL_MAX?.trim() || "1",
  });
}
