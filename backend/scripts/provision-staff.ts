import "dotenv/config";
import { pool } from "../src/db";
import type { StaffRole } from "../src/middleware/requireStaff";

const allowedRoles: StaffRole[] = ["admin", "staff", "viewer"];

function readArguments(args: string[]) {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (!key.startsWith("--") || !args[index + 1] || args[index + 1].startsWith("--")) {
      throw new Error("Use --issuer, --subject, --email and --role with a value for each.");
    }
    if (values.has(key)) throw new Error(`Duplicate argument: ${key}`);
    values.set(key, args[index + 1]);
    index += 1;
  }
  return values;
}

async function main() {
  const args = readArguments(process.argv.slice(2));
  const issuer = args.get("--issuer")?.trim();
  const subject = args.get("--subject")?.trim();
  const email = args.get("--email")?.trim().toLowerCase();
  const role = args.get("--role")?.trim() as StaffRole | undefined;

  if (!pool) throw new Error("DATABASE_URL is required; no staff identity was created.");
  if (!issuer || issuer.length > 500 || !URL.canParse(issuer)) throw new Error("Provide the exact OIDC issuer URL (maximum 500 characters).");
  if (!subject || subject.length > 255) throw new Error("Provide the exact OIDC subject (maximum 255 characters).");
  if (!email || email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new Error("Provide a valid staff email address.");
  if (!role || !allowedRoles.includes(role)) throw new Error("Role must be admin, staff, or viewer.");

  try {
    const result = await pool.query<{ id: string; email: string; role: StaffRole }>(
      `INSERT INTO staff_users (oidc_issuer, oidc_subject, email, role, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, email, role`,
      [issuer, subject, email, role],
    );
    const created = result.rows[0];
    process.stdout.write(`Created staff registry entry: ${created.id} | ${created.email} | ${created.role}\\n`);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      throw new Error("This OIDC issuer + subject is already registered. No existing role or status was changed.");
    }
    throw error;
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Staff provisioning failed.";
  process.stderr.write(`Staff provisioning failed: ${message}\\n`);
  process.exitCode = 1;
});
