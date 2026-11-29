import type { Request, Response, NextFunction } from "express";
import type { PlatformRole } from "./principal.js";

export function requireAuthenticated(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.principal) {
    res.status(401).json({ error: "authentication_required" });
    return;
  }
  next();
}

export function requireAnyRole(...allowed: PlatformRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.principal) {
      res.status(401).json({ error: "authentication_required" });
      return;
    }
    if (!req.principal.roles.some((role) => allowed.includes(role))) {
      res.status(403).json({ error: "insufficient_permission" });
      return;
    }
    next();
  };
}

export function requireDivisionScope(paramName = "divisionId") {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.principal) {
      res.status(401).json({ error: "authentication_required" });
      return;
    }
    const rawDivisionId = req.params[paramName];
    const divisionId = typeof rawDivisionId === "string" ? rawDivisionId : undefined;
    const isGlobal = req.principal.roles.includes("super_admin") ||
      req.principal.roles.includes("executive");
    if (!isGlobal && (!divisionId || !req.principal.divisionIds.includes(divisionId))) {
      res.status(403).json({ error: "division_scope_denied" });
      return;
    }
    next();
  };
}
