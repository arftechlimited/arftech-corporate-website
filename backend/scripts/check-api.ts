import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { spawn, type ChildProcess } from "node:child_process";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for API integration checks.");

const port = 43127;
const jwksPort = 43128;
const baseUrl = `http://127.0.0.1:${port}`;
const issuer = `http://127.0.0.1:${jwksPort}/`;
const audience = "arftech-admin-ci";
const pool = new Pool({ connectionString: databaseUrl, max: 2 });
let server: ChildProcess | undefined;
let jwksServer: Server | undefined;
let adminId: string | undefined;
let viewerId: string | undefined;
let enquiryId: string | undefined;
let contactEmail: string | undefined;
let organisationId: string | undefined;
let projectId: string | undefined;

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

async function tokenFor(subject: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: "arftech-ci-key" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

async function api(path: string, options: RequestInit = {}, token?: string) {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("content-type", "application/json");
  if (token) headers.set("authorization", `Bearer ${token}`);
  return fetch(`${baseUrl}${path}`, { ...options, headers });
}

let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let jwk: Awaited<ReturnType<typeof exportJWK>>;

async function main() {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  jwk = await exportJWK(pair.publicKey);
  jwk.kid = "arftech-ci-key";
  jwk.alg = "RS256";
  jwk.use = "sig";

  jwksServer = createServer((request, response) => {
    if (request.url !== "/.well-known/jwks.json") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve, reject) => {
    jwksServer!.once("error", reject);
    jwksServer!.listen(jwksPort, "127.0.0.1", resolve);
  });

  server = spawn(process.execPath, ["dist/server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      CORS_ORIGINS: "http://127.0.0.1:5173",
      STAFF_OIDC_ISSUER: issuer,
      STAFF_OIDC_AUDIENCE: audience,
      STAFF_OIDC_JWKS_URL: `http://127.0.0.1:${jwksPort}/.well-known/jwks.json`,
    },
    stdio: "ignore",
  });

  try {
    await waitForServer(server);
    const health = await api("/api/v1/health");
    assert.equal(health.status, 200, "health endpoint should be available");

    const readiness = await api("/api/v1/health/ready");
    assert.equal(readiness.status, 200, "readiness endpoint should confirm PostgreSQL connectivity");

    const invalid = await api("/api/v1/enquiries", {
      method: "POST",
      body: JSON.stringify({ fullName: "A", email: "invalid", category: "unknown" }),
    });
    assert.equal(invalid.status, 400, "invalid enquiry should be rejected");

    contactEmail = `ci-${Date.now()}@example.test`;
    const submitted = await api("/api/v1/enquiries", {
      method: "POST",
      body: JSON.stringify({
        fullName: "ARFTECH CI Test",
        email: contactEmail,
        category: "general",
        subject: "Automated integration check",
        message: "This is a temporary automated integration test enquiry.",
        consentToContact: true,
      }),
    });
    assert.equal(submitted.status, 201, "valid enquiry should be accepted");

    // The first invalid and valid requests above count toward the same client-IP window.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const withinLimit = await api("/api/v1/enquiries", {
        method: "POST",
        body: JSON.stringify({ fullName: "A", email: "invalid", category: "unknown" }),
      });
      assert.equal(withinLimit.status, 400, "requests within the five-request window should reach validation");
    }
    const rateLimited = await api("/api/v1/enquiries", {
      method: "POST",
      body: JSON.stringify({ fullName: "A", email: "invalid", category: "unknown" }),
    });
    assert.equal(rateLimited.status, 429, "the sixth enquiry request from one IP should be rate limited");
    const payload = await submitted.json() as { success?: boolean; data?: { reference?: string } };
    assert.equal(payload.success, true);
    assert.ok(payload.data?.reference, "successful submission should return a reference");
    enquiryId = payload.data.reference;

    const persisted = await pool.query<{ email: string; status: string }>(
      `SELECT c.email, e.status FROM enquiries e
       JOIN contacts c ON c.id = e.contact_id WHERE e.id = $1`,
      [enquiryId],
    );
    assert.equal(persisted.rowCount, 1, "enquiry should persist in PostgreSQL");
    assert.equal(persisted.rows[0].email, contactEmail);
    assert.equal(persisted.rows[0].status, "new");

    const noToken = await api("/api/v1/admin/overview");
    assert.equal(noToken.status, 401, "staff API should require a bearer token");

    const cors = await api("/api/v1/health", { headers: { origin: "https://untrusted.example" } });
    assert.equal(cors.status, 403, "unapproved browser origins should be rejected");

    const adminSubject = `ci-admin-${Date.now()}`;
    const viewerSubject = `ci-viewer-${Date.now()}`;
    const admin = await pool.query<{ id: string }>(
      "INSERT INTO staff_users (oidc_issuer, oidc_subject, email, role) VALUES ($1, $2, $3, 'admin') RETURNING id",
      [issuer, adminSubject, "ci-admin@example.test"],
    );
    adminId = admin.rows[0].id;
    const viewer = await pool.query<{ id: string }>(
      "INSERT INTO staff_users (oidc_issuer, oidc_subject, email, role) VALUES ($1, $2, $3, 'viewer') RETURNING id",
      [issuer, viewerSubject, "ci-viewer@example.test"],
    );
    viewerId = viewer.rows[0].id;
    const adminToken = await tokenFor(adminSubject);
    const viewerToken = await tokenFor(viewerSubject);

    const staffDirectory = await api("/api/v1/admin/staff?search=ci-", {}, adminToken);
    assert.equal(staffDirectory.status, 200, "admin should list staff accounts");
    const staffDirectoryPayload = await staffDirectory.json() as { data?: Array<{ id: string }> };
    assert.ok(staffDirectoryPayload.data?.some((item) => item.id === viewerId));
    const viewerStaffDirectory = await api("/api/v1/admin/staff", {}, viewerToken);
    assert.equal(viewerStaffDirectory.status, 403, "viewer must not access staff administration");
    const selfDemotion = await api(`/api/v1/admin/staff/${adminId}`, {
      method: "PATCH", body: JSON.stringify({ role: "viewer" }),
    }, adminToken);
    assert.equal(selfDemotion.status, 409, "admin must not demote their own account");
    const deactivateViewer = await api(`/api/v1/admin/staff/${viewerId}`, {
      method: "PATCH", body: JSON.stringify({ isActive: false }),
    }, adminToken);
    assert.equal(deactivateViewer.status, 200, "admin should deactivate another staff account");
    const inactiveViewer = await api("/api/v1/admin/overview", {}, viewerToken);
    assert.equal(inactiveViewer.status, 403, "deactivated staff account must lose access");
    const reactivateViewer = await api(`/api/v1/admin/staff/${viewerId}`, {
      method: "PATCH", body: JSON.stringify({ isActive: true, role: "viewer" }),
    }, adminToken);
    assert.equal(reactivateViewer.status, 200, "admin should reactivate a staff account");

    const overview = await api("/api/v1/admin/overview", {}, adminToken);
    assert.equal(overview.status, 200, "authorised admin should read overview");
    const viewerOverview = await api("/api/v1/admin/overview", {}, viewerToken);
    assert.equal(viewerOverview.status, 200, "viewer should be allowed read-only access");
    const viewerMutation = await api("/api/v1/admin/organisations", {
      method: "POST",
      body: JSON.stringify({ name: "Forbidden CI Organisation", organisationType: "business" }),
    }, viewerToken);
    assert.equal(viewerMutation.status, 403, "viewer must not create organisations");

    const organisationResponse = await api("/api/v1/admin/organisations", {
      method: "POST",
      body: JSON.stringify({ name: "ARFTECH CI Organisation", organisationType: "business", website: "https://example.test" }),
    }, adminToken);
    assert.equal(organisationResponse.status, 201, "staff admin should create organisation");
    const organisationPayload = await organisationResponse.json() as { data?: { id?: string } };
    assert.ok(organisationPayload.data?.id);
    organisationId = organisationPayload.data.id;

    const organisationList = await api("/api/v1/admin/organisations?search=ARFTECH%20CI", {}, adminToken);
    assert.equal(organisationList.status, 200, "admin should search organisations");
    const organisationListPayload = await organisationList.json() as { data?: Array<{ id: string }> };
    assert.ok(organisationListPayload.data?.some((item) => item.id === organisationId));

    const linked = await api(`/api/v1/admin/enquiries/${enquiryId}/organisation`, {
      method: "PATCH",
      body: JSON.stringify({ organisationId }),
    }, adminToken);
    assert.equal(linked.status, 200, "admin should link enquiry to organisation");

    const createdProject = await api("/api/v1/admin/projects", {
      method: "POST",
      body: JSON.stringify({
        enquiryId,
        serviceArea: "Software development",
        projectSummary: "Build and validate a secure digital platform for automated integration testing.",
        estimatedBudgetRange: "CI only",
        targetStartDate: "2027-01-15",
      }),
    }, adminToken);
    assert.equal(createdProject.status, 201, "admin should create project from enquiry");
    const projectPayload = await createdProject.json() as { data?: { id?: string } };
    assert.ok(projectPayload.data?.id);
    projectId = projectPayload.data.id;

    const duplicateProject = await api("/api/v1/admin/projects", {
      method: "POST",
      body: JSON.stringify({
        enquiryId,
        serviceArea: "Software development",
        projectSummary: "This duplicate project should be rejected by the API.",
      }),
    }, adminToken);
    assert.equal(duplicateProject.status, 409, "duplicate project creation should be rejected");

    const projectList = await api("/api/v1/admin/projects?status=received", {}, adminToken);
    assert.equal(projectList.status, 200, "admin should list projects");
    const projectListPayload = await projectList.json() as { data?: Array<{ id: string }> };
    assert.ok(projectListPayload.data?.some((item) => item.id === projectId));

    const projectStatus = await api(`/api/v1/admin/projects/${projectId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "reviewing", note: "CI workflow status transition." }),
    }, adminToken);
    assert.equal(projectStatus.status, 200, "admin should update project status");

    const activity = await api(`/api/v1/admin/projects/${projectId}/activity`, {}, adminToken);
    assert.equal(activity.status, 200, "admin should read project activity");

    const enquiryStatus = await api(`/api/v1/admin/enquiries/${enquiryId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "assigned" }),
    }, adminToken);
    assert.equal(enquiryStatus.status, 200, "admin should update enquiry status");

    const auditLog = await api("/api/v1/admin/audit?limit=100", {}, adminToken);
    assert.equal(auditLog.status, 200, "admin should read audit log");
    const auditLogPayload = await auditLog.json() as { data?: Array<{ event_type: string }> };
    assert.ok(auditLogPayload.data?.some((item) => item.event_type === "organisation.created"));
    const viewerAuditLog = await api("/api/v1/admin/audit", {}, viewerToken);
    assert.equal(viewerAuditLog.status, 403, "viewer must not read audit log");

    const audit = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM audit_events WHERE staff_user_id = $1",
      [adminId],
    );
    assert.ok(audit.rows[0].count >= 3, "mutating staff operations should create audit events");

    console.log("API integration checks passed: public enquiry intake, JWT/JWKS authentication, staff directory and lifecycle, role enforcement, organisation management, enquiry linking, project creation, project activity, status transitions, audit trail, and CORS.");
  } finally {
    if (projectId) await pool.query("DELETE FROM project_requests WHERE id = $1", [projectId]).catch(() => undefined);
    if (enquiryId) await pool.query("DELETE FROM enquiries WHERE id = $1", [enquiryId]).catch(() => undefined);
    if (contactEmail) await pool.query("DELETE FROM contacts WHERE email = $1", [contactEmail]).catch(() => undefined);
    if (organisationId) await pool.query("DELETE FROM organisations WHERE id = $1", [organisationId]).catch(() => undefined);
    if (adminId || viewerId) await pool.query("DELETE FROM audit_events WHERE staff_user_id = ANY($1::uuid[])", [[adminId, viewerId].filter(Boolean)]).catch(() => undefined);
    if (adminId || viewerId) await pool.query("DELETE FROM staff_users WHERE id = ANY($1::uuid[])", [[adminId, viewerId].filter(Boolean)]).catch(() => undefined);
    if (server && server.exitCode === null) {
      server.kill("SIGTERM");
      await Promise.race([new Promise<void>((resolve) => server?.once("exit", () => resolve())), delay(3000)]);
      if (server.exitCode === null) server.kill("SIGKILL");
    }
    if (jwksServer) await new Promise<void>((resolve) => jwksServer!.close(() => resolve()));
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("API integration checks failed:", error);
  process.exitCode = 1;
});
