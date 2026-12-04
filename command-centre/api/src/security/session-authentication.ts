import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { AuthenticatedPrincipal } from "./principal.js";
import type { ActiveWebSession, PostgresWebSessionStore } from "./postgres-session-store.js";
import { readSessionCookie } from "./session-cookies.js";

export interface SessionPrincipalResolver {
  resolve(session: ActiveWebSession): Promise<AuthenticatedPrincipal | null>;
}

export interface SessionAuthenticationOptions {
  store: Pick<PostgresWebSessionStore, "resolve" | "verifyCsrf">;
  principalResolver: SessionPrincipalResolver;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cookie-backed API authentication. It is deliberately injected rather than
 * enabled implicitly: the caller must provide a database-backed principal resolver.
 * Unsafe methods require a session-bound CSRF token in X-CSRF-Token.
 */
export function createSessionAuthenticationMiddleware(
  options: SessionAuthenticationOptions,
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const sessionToken = readSessionCookie(req.headers.cookie);
    if (!sessionToken) {
      next();
      return;
    }

    // Do not let two credential mechanisms compete for the same request.
    if (req.headers.authorization) {
      res.status(400).json({ error: "ambiguous_authentication_credentials" });
      return;
    }

    try {
      const session = await options.store.resolve(sessionToken);
      if (!session) {
        res.status(401).json({ error: "invalid_or_expired_session" });
        return;
      }

      if (!SAFE_METHODS.has(req.method.toUpperCase())) {
        const csrfToken = req.header("x-csrf-token");
        if (!csrfToken || !(await options.store.verifyCsrf(sessionToken, csrfToken))) {
          res.status(403).json({ error: "csrf_validation_failed" });
          return;
        }
      }

      const principal = await options.principalResolver.resolve(session);
      if (!principal || principal.subject !== session.identitySubject) {
        res.status(401).json({ error: "session_identity_unavailable" });
        return;
      }

      req.principal = principal;
      req.sessionAuthenticated = true;
      next();
    } catch {
      res.status(503).json({ error: "session_authentication_temporarily_unavailable" });
    }
  };
}
