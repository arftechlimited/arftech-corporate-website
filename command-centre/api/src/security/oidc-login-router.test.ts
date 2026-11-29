import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { createHash, randomBytes } from "node:crypto";
import { createOidcLoginRouter } from "./oidc-login-router.js";

const issuer = "https://identity.example/tenant";
const clientId = "arftech-command-centre";
const redirectUri = "https://command.arftech.com.ng/auth/oidc/callback";
const postLoginRedirectUrl = "https://command.arftech.com.ng/";

async function withServer(handler: ReturnType<typeof createOidcLoginRouter>, run: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use(handler);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

function setup(overrides: Record<string, unknown> = {}) {
  const transactions: Array<{ transaction: unknown; binding: string }> = [];
  const calls: string[] = [];
  const options = {
    issuer, clientId, clientSecret: "test-client-secret-only",
    redirectUri, postLoginRedirectUrl,
    transactionStore: {
      async create(transaction: unknown, binding: string) { transactions.push({ transaction, binding }); },
      async consume(_state: string, _binding: string) { return null; },
    },
    sessionStore: {
      async create() { return { sessionToken: randomBytes(32).toString("base64url"), csrfToken: randomBytes(32).toString("base64url"), expiresAt: new Date(Date.now() + 3_600_000).toISOString() }; },
      async revoke() { calls.push("revoke"); return true; },
      async verifyCsrf() { return true; },
    },
    principalResolver: { async resolve() { return null; } },
    fetcher: async () => new Response(JSON.stringify({
      issuer,
      authorization_endpoint: "https://identity.example/authorize",
      token_endpoint: "https://identity.example/token",
      jwks_uri: "https://identity.example/jwks",
    }), { status: 200, headers: { "content-type": "application/json" } }),
    ...overrides,
  };
  return { router: createOidcLoginRouter(options as Parameters<typeof createOidcLoginRouter>[0]), transactions, calls, options };
}

test("OIDC login redirects with state, nonce, PKCE S256 and secure browser binding", async () => {
  const { router, transactions } = setup();
  await withServer(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/auth/oidc/login`, { redirect: "manual" });
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get("location")!);
    assert.equal(location.origin, "https://identity.example");
    assert.equal(location.pathname, "/authorize");
    assert.equal(location.searchParams.get("client_id"), clientId);
    assert.equal(location.searchParams.get("response_type"), "code");
    assert.equal(location.searchParams.get("code_challenge_method"), "S256");
    assert.match(location.searchParams.get("state")!, /^[A-Za-z0-9_-]{43}$/);
    assert.match(location.searchParams.get("nonce")!, /^[A-Za-z0-9_-]{43}$/);
    assert.match(location.searchParams.get("code_challenge")!, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(transactions.length, 1);
    assert.equal(transactions[0]!.binding.length, 43);
    const cookie = response.headers.get("set-cookie")!;
    assert.match(cookie, /__Host-arftech_oidc_binding=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /SameSite=Lax/);
    assert.equal(response.headers.get("cache-control"), "no-store");
  });
});

test("invitation sign-in binds only the token digest to the OIDC transaction", async () => {
  const token=randomBytes(32).toString("base64url");
  const {router,transactions}=setup({invitationAcceptance:{async acceptByTokenHash(){return null;}}});
  await withServer(router,async(baseUrl)=>{
    const response=await fetch(baseUrl+"/auth/oidc/invitation-login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({invitationToken:token})});
    assert.equal(response.status,200);
    const body=await response.json() as {authorizationUrl:string};
    assert.equal(new URL(body.authorizationUrl).origin,"https://identity.example");
    assert.equal(body.authorizationUrl.includes(token),false);
    assert.equal(transactions.length,1);
    const transaction=transactions[0]!.transaction as {invitationTokenHash?:string};
    assert.equal(transaction.invitationTokenHash,createHash("sha256").update(token,"utf8").digest("hex"));
    assert.notEqual(transaction.invitationTokenHash,token);
    assert.match(response.headers.get("set-cookie")!,/__Host-arftech_oidc_binding=/);
  });
});

test("OIDC callback rejects state without the initiating browser binding", async () => {
  const { router } = setup();
  await withServer(router, async (baseUrl) => {
    const state = randomBytes(32).toString("base64url");
    const binding = randomBytes(32).toString("base64url");
    const response = await fetch(`${baseUrl}/auth/oidc/callback?code=authorization-code&state=${state}`, {
      headers: { Cookie: `__Host-arftech_oidc_binding=${binding}` },
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_or_expired_oidc_transaction" });
    assert.match(response.headers.get("set-cookie")!, /Max-Age=0/);
  });
});

test("logout requires CSRF validation before revoking and clears session cookies", async () => {
  let verified = false;
  let revoked = false;
  const { router } = setup({
    sessionStore: {
      async create() { throw new Error("unused"); },
      async revoke() { revoked = true; return true; },
      async verifyCsrf(_session: string, csrf: string) { verified = csrf === "csrf-token"; return verified; },
    },
  });
  await withServer(router, async (baseUrl) => {
    const session = randomBytes(32).toString("base64url");
    const denied = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: { Cookie: `__Host-arftech_session=${session}`, "X-CSRF-Token": "wrong" },
    });
    assert.equal(denied.status, 403);
    assert.equal(revoked, false);

    const accepted = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: { Cookie: `__Host-arftech_session=${session}`, "X-CSRF-Token": "csrf-token" },
    });
    assert.equal(accepted.status, 204);
    assert.equal(verified, true);
    assert.equal(revoked, true);
    assert.match(accepted.headers.get("set-cookie")!, /__Host-arftech_session=;/);
  });
});

test("rejects issuer query strings and insecure provider or redirect endpoints", () => {
  assert.throws(() => setup({ issuer: "https://identity.example/tenant?next=unsafe" }), /issuer_must_not_contain_query/);
  assert.throws(() => setup({ issuer: "http://identity.example/tenant" }), /must_be_https/);
  assert.throws(() => setup({ redirectUri: "http://command.arftech.com.ng/auth/oidc/callback" }), /must_be_https/);
  assert.throws(() => setup({ redirectUri: "https://api.arftech.com.ng/auth/oidc/callback" }), /must_share_origin/);
});
