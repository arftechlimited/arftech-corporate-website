export type PlatformRole =
  | "super_admin"
  | "executive"
  | "division_lead"
  | "project_manager"
  | "finance"
  | "staff"
  | "client_partner";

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
      sessionAuthenticated?: boolean;
    }
  }
}
