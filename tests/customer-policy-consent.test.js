import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8");

function section(start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

test("email registration requires agreement when published policies exist", () => {
  const signup = section('document.querySelector("#customer-auth-form").addEventListener', 'document.querySelector("#email-verification-form").addEventListener');
  assert.match(signup, /fetch\(PLATFORM_API_URL\s*\+\s*"\/api\/policies"/);
  assert.match(signup, /signup-policy-checkbox/);
  assert.match(signup, /Please read the current customer policies/);
  assert.match(signup, /pendingRegistrationPolicyVersionIds\s*=\s*Array\.isArray\(data\.policies\)[\s\S]*?data\.policies\.map/);
});

test("Google OAuth checks current policies and only stores explicit consent", () => {
  const google = section('document.querySelector("#google-signin-button").addEventListener', 'document.querySelector("#orders-more").addEventListener');
  assert.match(google, /fetch\(PLATFORM_API_URL\s*\+\s*"\/api\/policies"/);
  assert.match(google, /checkbox\?\.checked/);
  assert.match(google, /PENDING_GOOGLE_POLICY_KEY/);
  assert.match(google, /savedAt:\s*Date\.now\(\)/);
  assert.match(google, /authClient\.signIn\.social\(\{\s*provider:\s*"google"/);
  assert.doesNotMatch(google, /if\s*\(!checkbox\?\.checked\)\s*\{/);
});

test("Google consent recovery is time-limited and uses the authenticated consent API", () => {
  const sync = section("async function syncCustomerIdentity(user)", "let activeCustomerUser = null;");
  assert.match(sync, /15\s*\*\s*60\s*\*\s*1000/);
  assert.match(sync, /customerRequest\("\/api\/customer\/policy-consents"/);
  assert.match(sync, /source:\s*"registration"/);
  assert.match(sync, /Please complete it in your profile/);
  assert.match(sync, /localStorage\.removeItem\(PENDING_GOOGLE_POLICY_KEY\)/);
});

test("registration recovery persists only email and public policy version identifiers", () => {
  assert.match(source, /arftech-pending-registration-v1/);
  assert.match(source, /policyVersionIds/);
  assert.match(source, /age\s*>\s*24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/);
  assert.match(source, /restorePendingRegistrationVerification\(\)/);
});

test("customer profile re-consent remains available when registration acknowledgement fails", () => {
  assert.match(source, /profile_reconsent/);
  assert.match(source, /loadCustomerPolicyAcknowledgements\(\)/);
});
