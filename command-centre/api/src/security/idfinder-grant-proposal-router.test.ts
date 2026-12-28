import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { createIdFinderGrantProposalRouter } from "./idfinder-grant-proposal-router.js";
import type { AuthenticatedPrincipal } from "./principal.js";

const principal: AuthenticatedPrincipal = {
  subject: "approver-1",
  organisationId: "0e0c5e52-34c0-4a76-9d4a-c2e2d7cbf2a1",
  roles: ["super_admin"],
  divisionIds: [],
  projectIds: [],
};

async function withServer(router: ReturnType<typeof createIdFinderGrantProposalRouter>, work: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.principal = principal; next(); });
  app.use("/api", router);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address() as AddressInfo;
    await work(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("approval route fails closed when proposal storage is unavailable", async () => {
  await withServer(createIdFinderGrantProposalRouter(), async (url) => {
    const response = await fetch(`${url}/api/admin/idfinder/grant-proposals/11111111-1111-4111-8111-111111111111/approve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ approvalReason: "Independent approval review" }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "idfinder_proposal_storage_unavailable" });
  });
});

test("approval route does not claim a proposal when private service credentials are absent", async () => {
  const original = {
    secret: process.env.IDFINDER_INTERNAL_SERVICE_SECRET,
    adminKey: process.env.IDFINDER_GRANT_ADMIN_ASSERTION_PRIVATE_KEY,
    recipientKey: process.env.IDFINDER_RECIPIENT_ASSERTION_PRIVATE_KEY,
  };
  delete process.env.IDFINDER_INTERNAL_SERVICE_SECRET;
  delete process.env.IDFINDER_GRANT_ADMIN_ASSERTION_PRIVATE_KEY;
  delete process.env.IDFINDER_RECIPIENT_ASSERTION_PRIVATE_KEY;
  let transactions = 0;
  const db = {
    async query<Row>() {
      return { rows: [{ subject: principal.subject, organisation_id: principal.organisationId }] as Row[] };
    },
    async transaction<T>(_work: (tx: { query<Row>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }) => Promise<T>): Promise<T> {
      transactions += 1;
      throw new Error("transaction_should_not_start");
    },
  };
  try {
    await withServer(createIdFinderGrantProposalRouter(db), async (url) => {
      const response = await fetch(`${url}/api/admin/idfinder/grant-proposals/11111111-1111-4111-8111-111111111111/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ approvalReason: "Independent approval review" }),
      });
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: "idfinder_grant_approval_not_configured" });
      assert.equal(transactions, 0);
    });
  } finally {
    if (original.secret === undefined) delete process.env.IDFINDER_INTERNAL_SERVICE_SECRET;
    else process.env.IDFINDER_INTERNAL_SERVICE_SECRET = original.secret;
    if (original.adminKey === undefined) delete process.env.IDFINDER_GRANT_ADMIN_ASSERTION_PRIVATE_KEY;
    else process.env.IDFINDER_GRANT_ADMIN_ASSERTION_PRIVATE_KEY = original.adminKey;
    if (original.recipientKey === undefined) delete process.env.IDFINDER_RECIPIENT_ASSERTION_PRIVATE_KEY;
    else process.env.IDFINDER_RECIPIENT_ASSERTION_PRIVATE_KEY = original.recipientKey;
  }
});
