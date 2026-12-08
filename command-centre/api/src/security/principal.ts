export type PlatformRole =
  | "super_admin"
  | "executive"
  | "division_lead"
  | "project_manager"
  | "finance"
  | "staff"
  | "client_partner"
  | "pricing_editor"
  | "pricing_approver";

export interface AuthenticatedPrincipal {
  subject: string;
  roles: PlatformRole[];
  divisionIds: string[];
  projectIds: string[];
  organisationId?: string;
}

export interface TokenVerifier {
  verifyBearerToken(token: string): Promise<AuthenticatedPrincipal>;
}

declare global {
  namespace Express {
    interface Request {
      principal?: AuthenticatedPrincipal;
    }
  }
}
