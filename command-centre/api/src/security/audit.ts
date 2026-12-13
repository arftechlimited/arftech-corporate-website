import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import type { AuthenticatedPrincipal } from "./principal.js";

export type AuditOutcome = "success" | "denied" | "failure";

export interface AuditEvent {
  id: string;
  actorSubject: string | null;
  organisationId?: string;
  action: string;
  resourceType: string;
  outcome: AuditOutcome;
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
  occurredAt: string;
  metadata?: Record<string, unknown>;
}

export type AuditSink = (event: AuditEvent) => Promise<void>;
export type AuditSinkErrorHandler = (error: unknown, event: AuditEvent) => void;

declare global {
  namespace Express {
    interface Request {
      auditRequestId?: string;
    }
  }
}

/**
 * Records request metadata only. Never serialises headers, query strings,
 * request bodies, bearer tokens, cookies or response bodies.
 */
export function auditRequest(sink?: AuditSink, onSinkError?: AuditSinkErrorHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = randomUUID();
    req.auditRequestId = requestId;
    res.setHeader("x-request-id", requestId);

    res.once("finish", () => {
      if (!sink) return;

      const principal: AuthenticatedPrincipal | undefined = req.principal;
      const status = res.statusCode;
      const outcome: AuditOutcome =
        status >= 500 ? "failure" : status === 401 || status === 403 ? "denied" : "success";

      const event: AuditEvent = {
        id: randomUUID(),
        actorSubject: principal?.subject ?? null,
        organisationId: principal?.organisationId,
        action: req.method,
        // Route template avoids leaking identifiers embedded in URL paths.
        resourceType: req.route?.path
          ? String(req.route.path).slice(0, 160)
          : "unmatched_route",
        outcome,
        requestId,
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent")?.slice(0, 256) ?? null,
        occurredAt: new Date().toISOString(),
      };

      // Audit persistence must not break a response already sent to a client.
      // Surface persistence failures to an operational alerting hook when supplied.
      void sink(event).catch((error: unknown) => {
        try {
          onSinkError?.(error, event);
        } catch {
          // Alerting failures must never create an unhandled rejection.
        }
      });
    });

    next();
  };
}
