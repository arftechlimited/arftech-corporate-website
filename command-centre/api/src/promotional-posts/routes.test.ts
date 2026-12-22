import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createPromotionalAdminRouter } from "./routes.js";
import type { PromotionalDatabase } from "./contracts.js";

async function withServer(options: { roles?: string[]; db?: PromotionalDatabase } = {}) {
  const app = express();
  app.use((req, _res, next) => {
    req.principal = {
      subject: "super-admin-subject",
      roles: (options.roles || ["super_admin"]) as any,
      divisionIds: [],
      projectIds: [],
      organisationId: "00000000-0000-4000-8000-000000000001",
    };
    next();
  });
  app.use("/api/admin", createPromotionalAdminRouter(options.db));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not bind");
  return {
    url: "http://127.0.0.1:" + address.port + "/api/admin/promotional-posts/campaigns",
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

test("super admin can read organisation-scoped campaign history without delivery overclaims", async () => {
  let sql = "";
  let values: readonly unknown[] = [];
  const db: PromotionalDatabase = {
    async query<Row>(statement: string, parameters: readonly unknown[] = []) {
      sql = statement;
      values = parameters;
      return { rows: [{
        post_id: "11111111-1111-4111-8111-111111111111",
        campaign_id: "22222222-2222-4222-8222-222222222222",
        title: "New product",
        status: "sent",
        attempts: 1,
        recipient_count: 12,
        next_attempt_at: new Date("2026-12-22T10:00:00.000Z"),
        last_error: null,
        created_at: new Date("2026-12-22T09:55:00.000Z"),
        sent_at: new Date("2026-12-22T10:00:00.000Z"),
      }] as Row[] };
    },
  };
  const server = await withServer({ db });
  try {
    const response = await fetch(server.url);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(sql, /FROM promotional_campaign_outbox/);
    assert.match(sql, /p\.organisation_id=\$1::uuid/);
    assert.deepEqual(values, ["00000000-0000-4000-8000-000000000001"]);
    assert.equal(body.campaigns[0].status, "sent");
    assert.equal(body.campaigns[0].recipientCount, 12);
    assert.equal(body.campaigns[0].sentAt, "2026-12-22T10:00:00.000Z");
    assert.equal("deliveredCount" in body.campaigns[0], false);
  } finally {
    await server.close();
  }
});

test("non-super-admin roles cannot read promotional campaign history", async () => {
  let queried = false;
  const db: PromotionalDatabase = { async query<Row>() { queried = true; return { rows: [] as Row[] }; } };
  const server = await withServer({ roles: ["executive"], db });
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 403);
    assert.equal(queried, false);
  } finally {
    await server.close();
  }
});

test("campaign history fails closed when the database is unavailable", async () => {
  const server = await withServer();
  try {
    const response = await fetch(server.url);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "promotional_campaign_history_unavailable" });
  } finally {
    await server.close();
  }
});
