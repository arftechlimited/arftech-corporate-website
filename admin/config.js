// Deployment configuration only. Keep this file free of secrets.
// Set apiBaseUrl to the HTTPS API origin after deployment.
// Integrate an approved OIDC client that exposes window.arftechAuth.signIn(),
// getAccessToken(), and signOut(). Never store access tokens in localStorage.
window.ARFTECH_ADMIN_CONFIG = Object.freeze({
  apiBaseUrl: "",
  identityProviderConfigured: false
});
