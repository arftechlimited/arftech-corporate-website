# ARFTECH Command Centre Cloudflare Worker

Bridge-stage Worker for validating Cloudflare edge routing while the existing Command Centre API remains the runtime and system of record.

- Keeps staff authentication, roles, permissions, audit records and the Command Centre database on the existing API.
- Forwards request method, path, query, body and application headers without interpreting staff credentials.
- Does not cache API responses or retry state-changing requests.
- Health endpoint: `/__worker/health`.
- Deploys to a separate `workers.dev` hostname only; no production domain binding.

This bridge does not yet remove Render or reduce its hosting cost. A full migration requires an Express-to-Fetch adaptation, database transaction/connectivity review, and verification of staff authorization and audit behavior. Keep the existing service live until those checks pass.
