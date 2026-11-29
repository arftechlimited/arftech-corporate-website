import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "./app.js";
import type { AuthenticatedPrincipal, TokenVerifier } from "./security/principal.js";
import type { ExecutiveOverviewProvider } from "./dashboard/overview.js";

async function withServer(
  verifier: TokenVerifier | undefined,
  run: (baseUrl: string) => Promise<void>,
  overviewProvider?: ExecutiveOverviewProvider,
) {
  const server = createApp(verifier, undefined, overviewProvider).listen(0, "127.0.0.1");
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
};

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
