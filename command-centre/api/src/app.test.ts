import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "./app.js";
import type { AuthenticatedPrincipal, TokenVerifier } from "./security/principal.js";

async function withServer(
  verifier: TokenVerifier | undefined,
  run: (baseUrl: string) => Promise<void>,
) {
  const server = createApp(verifier).listen(0, "127.0.0.1");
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
