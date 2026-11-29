import { describe, expect, it, vi } from "vitest";
import { PostgresPrincipalResolver } from "./postgres-principal-resolver.js";
import type { SessionSqlClient } from "./postgres-session-store.js";

function database(rows: unknown[]): SessionSqlClient {
  return {
    query: vi.fn(async () => ({ rows })),
  };
}

const session = { identityProvider: "https://identity.example", identitySubject: "subject-123", expiresAt: new Date(Date.now()+60000).toISOString() };

describe("PostgresPrincipalResolver", () => {
  it("loads roles and scopes from trusted platform tables", async () => {
    const db = database([{
      subject: "subject-123", organisation_id: "org-uuid",
      roles: ["division_lead", "staff"],
      division_ids: ["software-engineering-digital-platforms"],
      project_ids: ["project-uuid"],
    }]);
    const principal = await new PostgresPrincipalResolver(db).resolve(session);
    expect(principal).toEqual({
      subject: "subject-123", organisationId: "org-uuid",
      roles: ["division_lead", "staff"],
      divisionIds: ["software-engineering-digital-platforms"],
      projectIds: ["project-uuid"],
    });
    const [sql, values] = vi.mocked(db.query).mock.calls[0]!;
    expect(String(sql)).toContain("organisation_memberships");
    expect(String(sql)).toContain("user_roles");
    expect(String(sql)).toContain("project_members");
    expect(values).toEqual(["https://identity.example", "subject-123"]);
  });

  it("denies identities without one unambiguous active organisation", async () => {
    expect(await new PostgresPrincipalResolver(database([])).resolve(session)).toBeNull();
  });

  it("rejects unexpected persisted roles instead of silently dropping them", async () => {
    const db = database([{
      subject: "subject-123", organisation_id: "org-uuid",
      roles: ["root_admin"], division_ids: [], project_ids: [],
    }]);
    await expect(new PostgresPrincipalResolver(db).resolve(session))
      .rejects.toThrow("invalid_persisted_platform_role");
  });

  it("rejects a row whose subject does not match the session", async () => {
    const db = database([{
      subject: "other-subject", organisation_id: "org-uuid",
      roles: [], division_ids: [], project_ids: [],
    }]);
    expect(await new PostgresPrincipalResolver(db).resolve(session)).toBeNull();
  });
});
