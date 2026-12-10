import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "./app.js";
import type { AuthenticatedPrincipal, TokenVerifier } from "./security/principal.js";
import type { ExecutiveOverviewProvider } from "./dashboard/overview.js";
import type { ProjectRepository } from "./projects/contracts.js";
import type { TaskRepository } from "./tasks/contracts.js";
import type { CrmRepository } from "./crm/contracts.js";
import type { ApprovalRepository } from "./approvals/contracts.js";
import type { FinanceRepository } from "./finance/contracts.js";
import type { HrRepository } from "./hr/contracts.js";
import type { RequestHandler } from "express";
import { createSessionAuthenticationMiddleware } from "./security/session-authentication.js";
import { createStoreFulfilmentRouter } from "./store-fulfilment/routes.js";

async function withServer(
  verifier: TokenVerifier | undefined,
  run: (baseUrl: string) => Promise<void>,
  overviewProvider?: ExecutiveOverviewProvider,
  projectRepository?: ProjectRepository,
  taskRepository?: TaskRepository,
  crmRepository?: CrmRepository,
  approvalRepository?: ApprovalRepository,
  financeRepository?: FinanceRepository,
  hrRepository?: HrRepository,
  sessionAuthentication?: RequestHandler,
  readinessCheck?: () => Promise<boolean>,
) {
  const server = createApp(verifier, undefined, overviewProvider, projectRepository, taskRepository, crmRepository, approvalRepository, financeRepository, hrRepository, undefined, undefined, readinessCheck, undefined, sessionAuthentication).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
}

const divisionLead: AuthenticatedPrincipal = {
  subject: "division-lead-1",
  roles: ["division_lead"],
  divisionIds: ["artificial-intelligence-automation"],
  projectIds: [],
  organisationId: "arftech",
};


test("protected production readiness endpoint rejects unauthorised roles", async () => {
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/admin/production-readiness`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "insufficient_permission" });
  });
});

test("executive production readiness reports safe configuration and live database status", async () => {
  const original = process.env;
  process.env = {
    ...original,
    DATABASE_URL: "postgresql://user:password@database.invalid:5432/platform",
    OIDC_ISSUER: "https://identity.example/tenant",
    OIDC_CLIENT_ID: "command-centre",
    OIDC_CLIENT_SECRET: "secret-value-must-not-leak",
    OIDC_REDIRECT_URI: "https://command.arftech.com.ng/auth/oidc/callback",
    OIDC_POST_LOGIN_REDIRECT_URL: "https://command.arftech.com.ng/",
    OIDC_TRANSACTION_ENCRYPTION_KEY: "a".repeat(64),
    PGSSL: "true",
  };
  try {
    await withServer({ verifyBearerToken: async () => executive }, async (base) => {
      const response = await fetch(`${base}/api/admin/production-readiness`, {
        headers: { authorization: "Bearer test-token" },
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const body = await response.json() as {
        status: string; databaseConnectivity: string; readyForBrowserLogin: boolean;
        items: Array<{ code: string }>;
      };
      assert.equal(body.status, "ready_with_warnings");
      assert.equal(body.databaseConnectivity, "reachable");
      assert.equal(body.readyForBrowserLogin, true);
      assert.ok(body.items.some(item => item.code === "invitation_email"));
      const serialized = JSON.stringify(body);
      assert.equal(serialized.includes("secret-value-must-not-leak"), false);
      assert.equal(serialized.includes("database.invalid"), false);
    }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, async () => true);
  } finally {
    process.env = original;
  }
});

test("production readiness masks database connectivity failures", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/admin/production-readiness`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { databaseConnectivity: string };
    assert.equal(body.databaseConnectivity, "unavailable");
  }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, async () => {
    throw new Error("database password and host must not leak");
  });
});

test("cookie-backed session authenticates API when OIDC bearer verifier is not configured", async () => {
  const sessionAuthentication = createSessionAuthenticationMiddleware({
    store: {
      resolve: async () => ({
        identityProvider: "arftech-oidc",
        identitySubject: divisionLead.subject,
        expiresAt: "2026-12-01T00:00:00.000Z",
      }),
      verifyCsrf: async () => true,
    } as never,
    principalResolver: { resolve: async () => divisionLead },
  });
  await withServer(undefined, async (base) => {
    const response = await fetch(`${base}/api/me`, {
      headers: { cookie: `__Host-arftech_session=${"A".repeat(43)}` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      subject: divisionLead.subject,
      roles: divisionLead.roles,
    });
  }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, sessionAuthentication);
});

test("cookie-backed session writes require CSRF validation before protected handlers", async () => {
  const sessionAuthentication = createSessionAuthenticationMiddleware({
    store: {
      resolve: async () => ({
        identityProvider: "arftech-oidc",
        identitySubject: divisionLead.subject,
        expiresAt: "2026-12-01T00:00:00.000Z",
      }),
      verifyCsrf: async () => false,
    } as never,
    principalResolver: { resolve: async () => divisionLead },
  });
  await withServer(undefined, async (base) => {
    const response = await fetch(`${base}/api/projects`, {
      method: "POST",
      headers: {
        cookie: `__Host-arftech_session=${"A".repeat(43)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "csrf_validation_failed" });
  }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, sessionAuthentication);
});

test("serves the Command Centre interface from the API origin", async () => {
  await withServer(undefined, async (base) => {
    const response = await fetch(base + "/");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /html/);
    const html = await response.text();
    assert.match(html, /ARFTECH Command Centre/);
    assert.equal(response.headers.get("cache-control"), "no-store");
  });
});

test("protected API remains closed without configured identity provider", async () => {
  await withServer(undefined, async (base) => {
    const response = await fetch(`${base}/api/me`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "identity_provider_not_configured" });
  });
});

test("rejects malformed bearer authorization header", async () => {
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/me`, {
      headers: { authorization: "Bearer token with-spaces" },
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "invalid_authorization_header" });
  });
});

test("authenticated division lead sees only assigned division", async () => {
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/divisions`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { divisions: Array<{ id: string }> };
    assert.deepEqual(body.divisions.map((division) => division.id), [
      "artificial-intelligence-automation",
    ]);
  });
});

test("non-executive cannot access executive overview", async () => {
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/executive/overview`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "insufficient_permission" });
  });
});

const executive: AuthenticatedPrincipal = {
  subject: "executive-1",
  roles: ["executive"],
  divisionIds: [],
  projectIds: [],
  organisationId: "arftech",
};

const sampleOverview = {
  generatedAt: "2026-11-29T12:00:00.000Z",
  organisation: {
    activeProjects: 0,
    projectsAtRisk: 0,
    openTasks: 0,
    overdueTasks: 0,
    openEnquiries: 0,
    pendingApprovals: 0,
  },
  divisions: [],
};

test("executive overview stays unavailable until a real data provider is configured", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/executive/overview`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "overview_data_source_not_configured" });
  });
});

test("executive overview returns validated provider data to executives", async () => {
  const provider: ExecutiveOverviewProvider = {
    getOverview: async (organisationId) => {
      assert.equal(organisationId, "arftech");
      return sampleOverview;
    },
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/executive/overview`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), sampleOverview);
  }, provider);
});

test("executive overview rejects invalid provider data without exposing internals", async () => {
  const provider: ExecutiveOverviewProvider = {
    getOverview: async () => ({ ...sampleOverview, organisation: { activeProjects: -1 } }),
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/executive/overview`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "overview_temporarily_unavailable" });
  }, provider);
});


test("project list is unavailable until a real repository is configured", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/projects`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "project_data_source_not_configured" });
  });
});

test("project creation enforces division scope before calling repository", async () => {
  let called = false;
  const repository: ProjectRepository = {
    list: async () => [],
    create: async () => { called = true; return {}; },
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/projects`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        referenceCode: "ARF-TEST-01",
        divisionId: "software-engineering-digital-platforms",
        title: "Out-of-scope project",
      }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "division_scope_denied" });
    assert.equal(called, false);
  }, undefined, repository);
});

test("project creation validates input and returns provider result", async () => {
  const repository: ProjectRepository = {
    list: async () => [],
    create: async (scope, input) => {
      assert.equal(scope.organisationId, "arftech");
      assert.equal(input.referenceCode, "ARF-TEST-02");
      return { id: "created-project" };
    },
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/projects`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        referenceCode: "ARF-TEST-02",
        divisionId: "software-engineering-digital-platforms",
        title: "Command Centre delivery",
      }),
    });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { project: { id: "created-project" } });
  }, undefined, repository);
});


test("task API remains unavailable without a configured repository", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/tasks`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "task_data_source_not_configured" });
  });
});

test("task creation blocks a division lead from another division", async () => {
  let called = false;
  const repository: TaskRepository = {
    list: async () => [],
    create: async () => { called = true; return {}; },
    update: async () => null,
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/tasks`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ divisionId: "software-engineering-digital-platforms", title: "Out of scope" }),
    });
    assert.equal(response.status, 403);
    assert.equal(called, false);
  }, undefined, undefined, repository);
});

test("task list validates status filters and passes tenant scope to repository", async () => {
  let receivedScope: unknown;
  const repository: TaskRepository = {
    list: async (scope, filters) => { receivedScope = scope; assert.deepEqual(filters, { divisionId: undefined, status: "blocked" }); return []; },
    create: async () => ({}),
    update: async () => null,
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const bad = await fetch(`${base}/api/tasks?status=unknown`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(bad.status, 400);
    const good = await fetch(`${base}/api/tasks?status=blocked`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(good.status, 200);
    assert.deepEqual(await good.json(), { tasks: [] });
    assert.equal((receivedScope as { organisationId: string }).organisationId, "arftech");
  }, undefined, undefined, repository);
});

test("task updates reject invalid identifiers and return not found safely", async () => {
  const repository: TaskRepository = {
    list: async () => [],
    create: async () => ({}),
    update: async () => null,
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const bad = await fetch(`${base}/api/tasks/not-a-uuid`, {
      method: "PATCH",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(bad.status, 400);
    const missing = await fetch(`${base}/api/tasks/123e4567-e89b-42d3-a456-426614174000`, {
      method: "PATCH",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(missing.status, 404);
  }, undefined, undefined, repository);
});


test("CRM endpoints remain unavailable until a repository is configured", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/crm/enquiries`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "crm_data_source_not_configured" });
  });
});

test("CRM enquiry creation validates data and passes tenant scope", async () => {
  let capturedOrganisation = "";
  const repository: CrmRepository = {
    list: async () => [],
    create: async (scope, input) => {
      capturedOrganisation = scope.organisationId;
      assert.equal(input.referenceCode, "CRM-TEST-01");
      return { id: "enquiry-created" };
    },
    update: async () => null,
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const bad = await fetch(`${base}/api/crm/enquiries`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ referenceCode: "bad ref", contactName: "X", subject: "x" }),
    });
    assert.equal(bad.status, 400);
    const good = await fetch(`${base}/api/crm/enquiries`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        referenceCode: "CRM-TEST-01",
        contactName: "Prospective Client",
        contactEmail: "client@example.com",
        subject: "Managed cloud services",
      }),
    });
    assert.equal(good.status, 201);
    assert.deepEqual(await good.json(), { enquiry: { id: "enquiry-created" } });
    assert.equal(capturedOrganisation, "arftech");
  }, undefined, undefined, undefined, repository);
});

test("CRM filters reject invalid pipeline status and enforce division scope", async () => {
  let listCalled = false;
  const repository: CrmRepository = {
    list: async () => { listCalled = true; return []; },
    create: async () => ({}),
    update: async () => null,
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const badStatus = await fetch(`${base}/api/crm/enquiries?status=active`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(badStatus.status, 400);
    const outsideDivision = await fetch(`${base}/api/crm/enquiries?divisionId=software-engineering-digital-platforms`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(outsideDivision.status, 403);
    assert.equal(listCalled, false);
  }, undefined, undefined, undefined, repository);
});

test("CRM update rejects malformed IDs and reports missing enquiries", async () => {
  const repository: CrmRepository = {
    list: async () => [],
    create: async () => ({}),
    update: async () => null,
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const invalid = await fetch(`${base}/api/crm/enquiries/nope`, {
      method: "PATCH",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ status: "proposal" }),
    });
    assert.equal(invalid.status, 400);
    const missing = await fetch(`${base}/api/crm/enquiries/123e4567-e89b-42d3-a456-426614174000`, {
      method: "PATCH",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ status: "proposal" }),
    });
    assert.equal(missing.status, 404);
  }, undefined, undefined, undefined, repository);
});


test("approval API fails closed without a configured repository", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/approvals`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "approval_data_source_not_configured" });
  });
});

test("approval submission validates payload and passes verified actor scope", async () => {
  let actor = "";
  const repository: ApprovalRepository = {
    listHistory: async () => [],
    list: async () => [],
    create: async (scope, input) => {
      actor = scope.actorSubject;
      assert.equal(input.resourceId, "REQ-001");
      return { id: "approval-created" };
    },
    decide: async () => null,
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const invalid = await fetch(`${base}/api/approvals`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ approvalType: "purchase", resourceType: "request", resourceId: "", summary: "x" }),
    });
    assert.equal(invalid.status, 400);
    const valid = await fetch(`${base}/api/approvals`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        approvalType: "purchase",
        resourceType: "purchase_request",
        resourceId: "REQ-001",
        summary: "Purchase of network equipment",
      }),
    });
    assert.equal(valid.status, 201);
    assert.deepEqual(await valid.json(), { approval: { id: "approval-created" } });
    assert.equal(actor, "executive-1");
  }, undefined, undefined, undefined, undefined, repository);
});

test("approval decisions are restricted to authorised roles", async () => {
  let decideCalled = false;
  const repository: ApprovalRepository = {
    listHistory: async () => [],
    list: async () => [],
    create: async () => ({}),
    decide: async () => { decideCalled = true; return {}; },
  };
  const staff: AuthenticatedPrincipal = {
    subject: "staff-1", roles: ["staff"], divisionIds: [], projectIds: [], organisationId: "arftech",
  };
  await withServer({ verifyBearerToken: async () => staff }, async (base) => {
    const response = await fetch(`${base}/api/approvals/123e4567-e89b-42d3-a456-426614174000/decision`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ decision: "approved", note: "Reviewed" }),
    });
    assert.equal(response.status, 403);
    assert.equal(decideCalled, false);
  }, undefined, undefined, undefined, undefined, repository);
});

test("approval decision requires a reason and handles non-actionable records", async () => {
  const repository: ApprovalRepository = {
    listHistory: async () => [],
    list: async () => [],
    create: async () => ({}),
    decide: async (scope, id, input) => {
      assert.equal(scope.organisationId, "arftech");
      assert.equal(id, "123e4567-e89b-42d3-a456-426614174000");
      assert.equal(input.decision, "approved");
      return null;
    },
  };
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const invalid = await fetch(`${base}/api/approvals/123e4567-e89b-42d3-a456-426614174000/decision`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ decision: "approved", note: "" }),
    });
    assert.equal(invalid.status, 400);
    const missing = await fetch(`${base}/api/approvals/123e4567-e89b-42d3-a456-426614174000/decision`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ decision: "approved", note: "Approved after review" }),
    });
    assert.equal(missing.status, 404);
  }, undefined, undefined, undefined, undefined, repository);
});


test("finance endpoints fail closed without a configured repository", async () => {
  await withServer({ verifyBearerToken: async () => executive }, async (base) => {
    const response = await fetch(`${base}/api/finance/requisitions`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "finance_data_source_not_configured" });
  });
});

test("finance requisition submission enforces division scope and decimal validation", async () => {
  let called = false;
  const repository: FinanceRepository = {
    listSuppliers: async () => [],
    createSupplier: async () => ({}),
    listRequisitions: async () => [],
    createRequisition: async () => { called = true; return { id: "req-1" }; },
    createBudget: async () => ({}),
    listBudgets: async () => [],
    getSummary: async () => ({ currency: "NGN", pendingRequisitions: 0, approvedCommitments: "0.00", recordedSpend: "0.00" }),
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const invalid = await fetch(`${base}/api/finance/requisitions`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        referenceCode: "ARF-PR-001", divisionId: "artificial-intelligence-automation",
        title: "Equipment", justification: "Required for project delivery.", amount: "100", currency: "NGN",
      }),
    });
    assert.equal(invalid.status, 400);
    const outside = await fetch(`${base}/api/finance/requisitions`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        referenceCode: "ARF-PR-002", divisionId: "software-engineering-digital-platforms",
        title: "Equipment", justification: "Required for project delivery.", amount: "100.00", currency: "NGN",
      }),
    });
    assert.equal(outside.status, 403);
    assert.equal(called, false);
  }, undefined, undefined, undefined, undefined, undefined, repository);
});

test("finance role can allocate budgets and repository receives tenant scope", async () => {
  let capturedOrganisation = "";
  const repository: FinanceRepository = {
    listSuppliers: async () => [],
    createSupplier: async () => ({}),
    listRequisitions: async () => [],
    createRequisition: async () => ({}),
    createBudget: async (scope, input) => {
      capturedOrganisation = scope.organisationId;
      assert.equal(input.allocatedAmount, "5000000.00");
      return { id: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c4", divisionId: input.divisionId, fiscalYear: input.fiscalYear, currency: input.currency, allocatedAmount: input.allocatedAmount, committedAmount: "0.00", spentAmount: "0.00" };
    },
    listBudgets: async () => [],
    getSummary: async () => ({ currency: "NGN", pendingRequisitions: 0, approvedCommitments: "0.00", recordedSpend: "0.00" }),
  };
  const financeUser: AuthenticatedPrincipal = {
    subject: "finance-1", roles: ["finance"], divisionIds: [], projectIds: [], organisationId: "arftech",
  };
  await withServer({ verifyBearerToken: async () => financeUser }, async (base) => {
    const response = await fetch(`${base}/api/finance/budgets`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        divisionId: "software-engineering-digital-platforms",
        fiscalYear: 2027, currency: "NGN", allocatedAmount: "5000000.00",
      }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json() as { budget: { divisionId: string } }).budget.divisionId, "software-engineering-digital-platforms");
    assert.equal(capturedOrganisation, "arftech");
  }, undefined, undefined, undefined, undefined, undefined, repository);
});


test("HR endpoints fail closed without a configured repository", async () => {
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/hr/staff`, { headers: { authorization: "Bearer test-token" } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "hr_data_source_not_configured" });
  });
});

test("HR leave request validates dates and returns tenant-scoped result", async () => {
  let receivedScope = "";
  const hrRepository: HrRepository = {
    listStaff: async () => [],
    createStaff: async () => ({}),
    listLeaveRequests: async () => [],
    createLeaveRequest: async (scope, input) => {
      receivedScope = scope.organisationId;
      return {
        id: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
        employeeProfileId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c2",
        leaveType: input.leaveType, startDate: input.startDate, endDate: input.endDate,
        reason: input.reason, status: "pending",
        approvalId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c3",
        createdAt: "2026-11-29T10:00:00.000Z",
      };
    },
    listAttendance: async () => [],
    clockIn: async () => ({}),
    clockOut: async () => ({}),
    listAnnouncements: async () => [],
    createAnnouncement: async () => ({}),
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const invalid = await fetch(`${base}/api/hr/leave-requests`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        leaveType: "annual", startDate: "2026-12-10", endDate: "2026-12-01",
        reason: "Family leave request.",
      }),
    });
    assert.equal(invalid.status, 400);
    const valid = await fetch(`${base}/api/hr/leave-requests`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        leaveType: "annual", startDate: "2026-12-01", endDate: "2026-12-05",
        reason: "Family leave request for these dates.",
      }),
    });
    assert.equal(valid.status, 201);
    assert.equal(receivedScope, "arftech");
  }, undefined, undefined, undefined, undefined, undefined, undefined, hrRepository);
});

test("HR staff profile creation is restricted to executive administrators", async () => {
  let created = false;
  const hrRepository: HrRepository = {
    listStaff: async () => [],
    createStaff: async () => { created = true; return {}; },
    listLeaveRequests: async () => [],
    createLeaveRequest: async () => ({}),
    listAttendance: async () => [],
    clockIn: async () => ({}),
    clockOut: async () => ({}),
    listAnnouncements: async () => [],
    createAnnouncement: async () => ({}),
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/hr/staff`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        userId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
        employeeCode: "ARF-EMP-001", divisionId: "artificial-intelligence-automation",
        jobTitle: "Software Engineer", startDate: "2026-11-29",
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(created, false);
  }, undefined, undefined, undefined, undefined, undefined, undefined, hrRepository);
});


test("attendance API validates ranges and keeps clock events self-service", async () => {
  let scopeDivisionIds: readonly string[] = [];
  const hrRepository: HrRepository = {
    listStaff: async () => [], createStaff: async () => ({}),
    listLeaveRequests: async () => [], createLeaveRequest: async () => ({}),
    listAttendance: async (scope) => { scopeDivisionIds = scope.divisionIds; return []; },
    clockIn: async () => ({
      id: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
      staffProfileId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c2",
      workDate: "2026-11-29", clockInAt: "2026-11-29T08:00:00.000Z",
      clockOutAt: null, status: "present",
    }),
    clockOut: async () => ({}), listAnnouncements: async () => [],
    createAnnouncement: async () => ({}),
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const invalid = await fetch(`${base}/api/hr/attendance?from=2026-12-10&to=2026-12-01`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(invalid.status, 400);
    const listed = await fetch(`${base}/api/hr/attendance?from=2026-11-01&to=2026-11-29`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(listed.status, 200);
    assert.deepEqual(scopeDivisionIds, ["artificial-intelligence-automation"]);
    const clocked = await fetch(`${base}/api/hr/attendance/clock-in`, {
      method: "POST", headers: { authorization: "Bearer test-token" },
    });
    assert.equal(clocked.status, 201);
  }, undefined, undefined, undefined, undefined, undefined, undefined, hrRepository);
});

test("division leads cannot publish organisation-wide announcements", async () => {
  let published = false;
  const hrRepository: HrRepository = {
    listStaff: async () => [], createStaff: async () => ({}),
    listLeaveRequests: async () => [], createLeaveRequest: async () => ({}),
    listAttendance: async () => [], clockIn: async () => ({}), clockOut: async () => ({}),
    listAnnouncements: async () => [],
    createAnnouncement: async () => { published = true; return {}; },
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/hr/announcements`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        title: "Company-wide notice",
        body: "This announcement is intended for everyone in the organisation.",
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(published, false);
  }, undefined, undefined, undefined, undefined, undefined, undefined, hrRepository);
});


test("lifecycle endpoints fail closed when the workflow repository is absent", async () => {
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/hr/lifecycle-cases`, {
      headers: { authorization: "Bearer test-token" },
    });
    assert.equal(response.status, 503);
  });
});

test("lifecycle case creation validates payload before repository access", async () => {
  let called = false;
  const hrRepository: HrRepository = {
    listStaff: async () => [], createStaff: async () => ({}),
    listLeaveRequests: async () => [], createLeaveRequest: async () => ({}),
    listAttendance: async () => [], clockIn: async () => ({}), clockOut: async () => ({}),
    listAnnouncements: async () => [], createAnnouncement: async () => ({}),
    createLifecycleCase: async () => { called = true; return {}; },
  };
  await withServer({ verifyBearerToken: async () => divisionLead }, async (base) => {
    const response = await fetch(`${base}/api/hr/lifecycle-cases`, {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ staffProfileId: "not-a-uuid", type: "onboarding" }),
    });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  }, undefined, undefined, undefined, undefined, undefined, undefined, hrRepository);
});

test("approval authority policies are super-admin controlled and validated", async () => {
 let saved=false;
 const repository: ApprovalRepository={
  list:async()=>[],create:async()=>({}),decide:async()=>null,listHistory:async()=>[],
  listPolicies:async scope=>{assert.equal(scope.organisationId,"arftech");return [];},
  upsertPolicy:async(scope,input)=>{saved=true;assert.equal(scope.actorSubject,"root-1");assert.equal(input.escalationHours,24);return input;},
 };
 const root: AuthenticatedPrincipal={subject:"root-1",roles:["super_admin"],divisionIds:[],projectIds:[],organisationId:"arftech"};
 await withServer({verifyBearerToken:async()=>root},async base=>{
  const list=await fetch(base+"/api/approvals/policies",{headers:{authorization:"Bearer test-token"}});
  assert.equal(list.status,200);
  const invalid=await fetch(base+"/api/approvals/policies",{method:"PUT",headers:{authorization:"Bearer test-token","content-type":"application/json"},body:JSON.stringify({approvalType:"purchase",approverRoles:["staff"],escalationHours:24,active:true})});
  assert.equal(invalid.status,400);
  const valid=await fetch(base+"/api/approvals/policies",{method:"PUT",headers:{authorization:"Bearer test-token","content-type":"application/json"},body:JSON.stringify({approvalType:"purchase",approverRoles:["finance","executive"],escalationHours:24,active:true})});
  assert.equal(valid.status,200);assert.equal(saved,true);
 },undefined,undefined,undefined,undefined,repository);
});

test("private delivery-rate feed passes only its exact GET path to the mandatory operations-secret check", async () => {
  const secret = "d".repeat(48);
  const database = {
    query: async <Row = Record<string, unknown>>(sql: string): Promise<{ rows: Row[] }> => {
      assert.match(sql, /is_active = true/);
      assert.match(sql, /service_level = 'normal'/);
      return { rows: [{ dispatch_state: "FCT", destination_state: "KADUNA", amount_kobo: 250000 }] as Row[] };
    },
  };
  const router = createStoreFulfilmentRouter({ database, operationsSecret: secret });
  const app = createApp(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  try {
    const url = `http://127.0.0.1:${address.port}/api/internal/store/delivery-rates`;
    const missing = await fetch(url);
    assert.equal(missing.status, 401);
    assert.deepEqual(await missing.json(), { error: "invalid_store_operations_credentials" });
    const wrong = await fetch(url, { headers: { "x-arftech-store-operations-secret": "w".repeat(48) } });
    assert.equal(wrong.status, 401);
    const valid = await fetch(url, { headers: { "x-arftech-store-operations-secret": secret } });
    assert.equal(valid.status, 200);
    const body = await valid.json() as { rates: Array<{ amount_kobo: number }> };
    assert.equal(body.rates[0]?.amount_kobo, 250000);
    const post = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(post.status, 503);
    assert.deepEqual(await post.json(), { error: "identity_provider_not_configured" });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
