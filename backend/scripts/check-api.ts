import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for API integration checks.");

const port = 43127;
const baseUrl = `http://127.0.0.1:${port}`;
const pool = new Pool({ connectionString: databaseUrl, max: 1 });
let server: ChildProcess | undefined;

async function waitForServer(child: ChildProcess) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`API server exited early with code ${child.exitCode}`);
    try {
      const response = await fetch(`${baseUrl}/api/v1/health`);
      if (response.ok) return;
    } catch { /* server is still starting */ }
    await delay(250);
  }
  throw new Error("API server did not become ready within 10 seconds.");
}

async function main() {
  server = spawn(process.execPath, ["dist/server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      CORS_ORIGINS: "http://127.0.0.1:5173",
      STAFF_OIDC_ISSUER: "",
      STAFF_OIDC_AUDIENCE: "",
      STAFF_OIDC_JWKS_URL: "",
    },
    stdio: "ignore",
  });
  try {
    await waitForServer(server);

    const health = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(health.status, 200, "health endpoint should be available");

    const invalid = await fetch(`${baseUrl}/api/v1/enquiries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fullName: "A", email: "invalid", category: "unknown" }),
    });
    assert.equal(invalid.status, 400, "invalid enquiry should be rejected");

    const email = `ci-${Date.now()}@example.test`;
    const submitted = await fetch(`${baseUrl}/api/v1/enquiries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "ARFTECH CI Test", email, category: "general",
        subject: "Automated integration check",
        message: "This is a temporary automated integration test enquiry.",
        consentToContact: true,
      }),
    });
    assert.equal(submitted.status, 201, "valid enquiry should be accepted");
    const payload = await submitted.json() as { success?: boolean; data?: { reference?: string } };
    assert.equal(payload.success, true);
    assert.ok(payload.data?.reference, "successful submission should return a reference");

    const persisted = await pool.query<{ email: string; status: string }>(
      `SELECT c.email, e.status
       FROM enquiries e JOIN contacts c ON c.id = e.contact_id
       WHERE e.id = $1`,
      [payload.data.reference],
    );
    assert.equal(persisted.rowCount, 1, "enquiry should persist in PostgreSQL");
    assert.equal(persisted.rows[0].email, email);
    assert.equal(persisted.rows[0].status, "new");

    const admin = await fetch(`${baseUrl}/api/v1/admin/overview`);
    assert.equal(admin.status, 503, "staff API must fail closed when OIDC is not configured");

    const cors = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { origin: "https://untrusted.example" },
    });
    assert.equal(cors.status, 403, "unapproved browser origins should be rejected");

    await pool.query("DELETE FROM enquiries WHERE id = $1", [payload.data.reference]);
    await pool.query("DELETE FROM contacts WHERE email = $1", [email]);
    console.log("API integration checks passed: health, validation, enquiry persistence, staff fail-closed, and CORS.");
  } finally {
    if (server && server.exitCode === null) {
      server.kill("SIGTERM");
      await Promise.race([new Promise<void>((resolve) => server?.once("exit", () => resolve())), delay(3000)]);
      if (server.exitCode === null) server.kill("SIGKILL");
    }
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("API integration checks failed:", error);
  process.exitCode = 1;
});
