import { createApp } from "./app.js";
import { createOidcTokenVerifier } from "./security/oidc-verifier.js";

const port = Number(process.env.PORT ?? 10000);
const issuer = process.env.OIDC_ISSUER;
const audience = process.env.OIDC_AUDIENCE;
const jwksUrl = process.env.OIDC_JWKS_URL;

const configuredCount = [issuer, audience, jwksUrl].filter(Boolean).length;
if (configuredCount !== 0 && configuredCount !== 3) {
  throw new Error("OIDC configuration is incomplete; set OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URL together");
}

const tokenVerifier = configuredCount === 3
  ? createOidcTokenVerifier({ issuer: issuer!, audience: audience!, jwksUrl: jwksUrl! })
  : undefined;

const app = createApp(tokenVerifier);

app.listen(port, "0.0.0.0", () => {
  console.log(`ARFTECH Command Centre API scaffold listening on ${port}`);
  console.log(tokenVerifier ? "OIDC verifier configured" : "Protected API disabled: OIDC identity provider not configured");
});
