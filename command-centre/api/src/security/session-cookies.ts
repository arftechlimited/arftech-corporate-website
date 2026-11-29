const SESSION_COOKIE_NAME = "__Host-arftech_session";
const SESSION_COOKIE_PATH = "/";
const OIDC_BINDING_COOKIE_NAME = "__Host-arftech_oidc_binding";
const OIDC_BINDING_TTL_SECONDS = 10 * 60;
const MAX_COOKIE_TOKEN_LENGTH = 256;

function validOpaqueToken(value: string): boolean {
  return typeof value === "string" &&
    value.length >= 32 &&
    value.length <= MAX_COOKIE_TOKEN_LENGTH &&
    /^[A-Za-z0-9_-]+$/.test(value);
}

function validExpiry(value: string): Date {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
    throw new Error("invalid_session_cookie_expiry");
  }
  return date;
}

/** Always emits a host-only, Secure, HttpOnly, SameSite=Lax session cookie. */
export function createSessionCookie(token: string, expiresAt: string): string {
  if (!validOpaqueToken(token)) throw new Error("invalid_session_cookie_token");
  const expiry = validExpiry(expiresAt);
  const maxAge = Math.max(0, Math.floor((expiry.getTime() - Date.now()) / 1000));
  return `${SESSION_COOKIE_NAME}=${token}; Path=${SESSION_COOKIE_PATH}; Max-Age=${maxAge}; Expires=${expiry.toUTCString()}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=${SESSION_COOKIE_PATH}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax`;
}

/**
 * Reads exactly one session cookie. Duplicate cookie names are rejected to prevent
 * ambiguous parsing and cookie-tossing behaviour.
 */
export function readSessionCookie(cookieHeader: string | undefined): string | null {
  if (typeof cookieHeader !== "string" || cookieHeader.length > 8_192) return null;
  const matches = cookieHeader.split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (matches.length !== 1) return null;
  const value = matches[0]!.slice(SESSION_COOKIE_NAME.length + 1);
  return validOpaqueToken(value) ? value : null;
}

export const sessionCookieName = SESSION_COOKIE_NAME;


/** Short-lived HttpOnly cookie binding an OIDC callback to its initiating browser. */
export function createOidcBindingCookie(token: string): string {
  if (!validOpaqueToken(token)) throw new Error("invalid_oidc_binding_cookie_token");
  return `${OIDC_BINDING_COOKIE_NAME}=${token}; Path=/; Max-Age=${OIDC_BINDING_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearOidcBindingCookie(): string {
  return `${OIDC_BINDING_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax`;
}

/** Reads exactly one browser-binding cookie; duplicate names are rejected. */
export function readOidcBindingCookie(cookieHeader: string | undefined): string | null {
  if (typeof cookieHeader !== "string" || cookieHeader.length > 8_192) return null;
  const matches = cookieHeader.split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(`${OIDC_BINDING_COOKIE_NAME}=`));
  if (matches.length !== 1) return null;
  const value = matches[0]!.slice(OIDC_BINDING_COOKIE_NAME.length + 1);
  return validOpaqueToken(value) ? value : null;
}
