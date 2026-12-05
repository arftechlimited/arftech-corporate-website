import { Client } from "pg";

interface Env {
  HYPERDRIVE: { connectionString: string };
  PROBE_TOKEN: string;
}

/**
 * Isolated, read-only Hyperdrive connectivity proof.
 * This is a separate Worker from the production bridge. It never reads or
 * changes application tables. The transaction check always rolls back.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/__probe/database") {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "POST", "Cache-Control": "no-store" },
      });
    }
    const supplied = request.headers.get("authorization") ?? "";
    if (!env.PROBE_TOKEN || supplied !== `Bearer ${env.PROBE_TOKEN}`) {
      return Response.json({ error: "unauthorized" }, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (!env.HYPERDRIVE?.connectionString) {
      return Response.json({ error: "database_binding_missing" }, { status: 503 });
    }

    const client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
    let transactionStarted = false;
    try {
      await client.connect();
      const ping = await client.query<{ result: number }>("SELECT 1 AS result");
      await client.query("BEGIN READ ONLY");
      transactionStarted = true;
      const transaction = await client.query<{ result: number }>("SELECT 1 AS result");
      await client.query("ROLLBACK");
      transactionStarted = false;

      return Response.json({
        status: "ok",
        driver: "node-postgres",
        connectivity: ping.rows[0]?.result === 1,
        readOnlyTransactionRollback: transaction.rows[0]?.result === 1,
      }, { headers: { "Cache-Control": "no-store" } });
    } catch {
      if (transactionStarted) {
        try { await client.query("ROLLBACK"); } catch { /* preserve safe failure response */ }
      }
      return Response.json({ error: "database_probe_failed" }, { status: 503 });
    } finally {
      try { await client.end(); } catch { /* close best-effort */ }
    }
  },
};
