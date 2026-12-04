import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { pool } from "../db";

export type StaffRole = "admin" | "staff" | "viewer";
declare global {
  namespace Express {
    interface Request { staff?: { id: string; email: string; role: StaffRole }; }
  }
}

const issuer = process.env.STAFF_OIDC_ISSUER;
const audience = process.env.STAFF_OIDC_AUDIENCE;
const jwksUrl = process.env.STAFF_OIDC_JWKS_URL;
const jwks = jwksUrl ? createRemoteJWKSet(new URL(jwksUrl)) : null;

export async function requireStaff(request: Request, response: Response, next: NextFunction) {
  if (!pool || !issuer || !audience || !jwks) {
    response.status(503).json({ success: false, error: { code: "STAFF_AUTH_NOT_CONFIGURED", message: "Staff administration is not configured." } });
    return;
  }
  const authorization = request.header("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) {
    response.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Staff sign-in is required." } });
    return;
  }
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience });
    if (typeof payload.sub !== "string" || typeof payload.iss !== "string") {
      response.status(401).json({ success: false, error: { code: "INVALID_TOKEN", message: "The sign-in token is invalid." } });
      return;
    }
    const result = await pool.query<{ id: string; email: string; role: StaffRole }>(
      "SELECT id, email, role FROM staff_users WHERE oidc_issuer = $1 AND oidc_subject = $2 AND is_active = TRUE LIMIT 1",
      [payload.iss, payload.sub],
    );
    if (!result.rowCount) {
      response.status(403).json({ success: false, error: { code: "STAFF_ACCESS_DENIED", message: "This account is not authorised for ARFTECH administration." } });
      return;
    }
    request.staff = result.rows[0];
    next();
  } catch {
    response.status(401).json({ success: false, error: { code: "INVALID_TOKEN", message: "The sign-in token is invalid or expired." } });
  }
}

export function requireRole(...roles: StaffRole[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.staff || !roles.includes(request.staff.role)) {
      response.status(403).json({ success: false, error: { code: "INSUFFICIENT_ROLE", message: "You do not have permission for this action." } });
      return;
    }
    next();
  };
}
