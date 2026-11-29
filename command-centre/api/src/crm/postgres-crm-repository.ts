import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { CrmAccessScope, CrmRepository, CreateEnquiry, UpdateEnquiry } from "./contracts.js";

interface UserRow { id: string }
interface EnquiryRow {
  id: string; reference_code: string; division_id: string | null;
  contact_name: string; contact_email: string | null; contact_phone: string | null;
  subject: string; source: string | null;
  status: "new" | "qualified" | "proposal" | "won" | "lost" | "closed";
  owner_user_id: string | null; next_action_at: Date | string | null;
}
const mapEnquiry = (r: EnquiryRow) => ({
  id: r.id, referenceCode: r.reference_code, divisionId: r.division_id,
  contactName: r.contact_name, contactEmail: r.contact_email,
  contactPhone: r.contact_phone, subject: r.subject, source: r.source,
  status: r.status, ownerUserId: r.owner_user_id,
  nextActionAt: r.next_action_at ? new Date(r.next_action_at).toISOString() : null,
});
const COLUMNS = `id, reference_code, division_id, contact_name, contact_email,
  contact_phone, subject, source, status, owner_user_id, next_action_at`;

async function activeActor(tx: ApprovalTransaction, scope: CrmAccessScope) {
  const result = await tx.query<UserRow>(
    `SELECT u.id FROM platform_users u
     JOIN organisation_memberships m ON m.user_id = u.id
     JOIN organisations o ON o.id = m.organisation_id
     WHERE m.organisation_id = $1::uuid AND u.identity_subject = $2
       AND u.is_active = true AND m.membership_status = 'active' AND o.status = 'active'
     FOR SHARE`,
    [scope.organisationId, scope.actorSubject],
  );
  if (!result.rows[0]) throw new Error("active_organisation_membership_required");
  return result.rows[0].id;
}

async function validateOwner(tx: ApprovalTransaction, organisationId: string, ownerId: string | null | undefined) {
  if (!ownerId) return;
  const result = await tx.query<UserRow>(
    `SELECT u.id FROM platform_users u
     JOIN organisation_memberships m ON m.user_id = u.id
     WHERE m.organisation_id = $1::uuid AND m.user_id = $2::uuid
       AND m.membership_status = 'active' AND u.is_active = true`,
    [organisationId, ownerId],
  );
  if (!result.rows[0]) throw new Error("enquiry_owner_must_be_active_tenant_member");
}

/** Tenant- and division-scoped CRM enquiry repository. Contact data is kept out of audit metadata. */
export class PostgresCrmRepository implements CrmRepository {
  constructor(private readonly db: ApprovalDatabase, private readonly uuid: () => string = randomUUID) {}

  async list(scope: CrmAccessScope, filters: { divisionId?: string; status?: EnquiryRow["status"] }) {
    const result = await this.db.query<EnquiryRow>(
      `SELECT e.${COLUMNS.split(", ").join(", e.")}
       FROM enquiries e
       JOIN organisations o ON o.id = e.organisation_id AND o.status = 'active'
       JOIN organisation_memberships m ON m.organisation_id = e.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       WHERE e.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::text IS NULL OR e.division_id = $3)
         AND ($4::text IS NULL OR e.status = $4)
         AND ($5::boolean = true OR e.division_id = ANY($6::text[])
              OR e.owner_user_id = u.id)
       ORDER BY e.updated_at DESC LIMIT 200`,
      [scope.organisationId, scope.actorSubject, filters.divisionId ?? null,
        filters.status ?? null, scope.organisationWide, scope.divisionIds],
    );
    return result.rows.map(mapEnquiry);
  }

  async create(scope: CrmAccessScope, input: CreateEnquiry) {
    if (input.divisionId && !scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) {
      throw new Error("division_scope_denied");
    }
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      if (input.divisionId) {
        const division = await tx.query<{ id: string }>(
          "SELECT id FROM divisions WHERE id = $1 AND is_active = true", [input.divisionId],
        );
        if (!division.rows[0]) throw new Error("active_division_required");
      }
      await validateOwner(tx, scope.organisationId, input.ownerUserId);
      const id = this.uuid();
      const inserted = await tx.query<EnquiryRow>(
        `INSERT INTO enquiries
          (id, organisation_id, division_id, reference_code, contact_name,
           contact_email, contact_phone, subject, source, owner_user_id, next_action_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10::uuid, $11::timestamptz)
         RETURNING ${COLUMNS}`,
        [id, scope.organisationId, input.divisionId ?? null, input.referenceCode,
          input.contactName, input.contactEmail ?? null, input.contactPhone ?? null,
          input.subject, input.source ?? null, input.ownerUserId ?? actorId, input.nextActionAt ?? null],
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'crm.enquiry.created', 'enquiry', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, id, this.uuid(),
          JSON.stringify({ referenceCode: input.referenceCode, divisionId: input.divisionId ?? null, status: "new" })],
      );
      if (!inserted.rows[0]) throw new Error("enquiry_insert_returned_no_row");
      return mapEnquiry(inserted.rows[0]);
    });
  }

  async update(scope: CrmAccessScope, enquiryId: string, input: UpdateEnquiry) {
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      const locked = await tx.query<EnquiryRow>(
        `SELECT ${COLUMNS} FROM enquiries e
         WHERE e.id = $1::uuid AND e.organisation_id = $2::uuid
           AND ($3::boolean = true OR e.division_id = ANY($4::text[]) OR e.owner_user_id = $5::uuid)
         FOR UPDATE`,
        [enquiryId, scope.organisationId, scope.organisationWide, scope.divisionIds, actorId],
      );
      if (!locked.rows[0]) return null;
      if (input.divisionId !== undefined && input.divisionId !== null
          && !scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) {
        throw new Error("division_scope_denied");
      }
      if (input.divisionId) {
        const division = await tx.query<{ id: string }>(
          "SELECT id FROM divisions WHERE id = $1 AND is_active = true", [input.divisionId],
        );
        if (!division.rows[0]) throw new Error("active_division_required");
      }
      if (input.ownerUserId !== undefined) await validateOwner(tx, scope.organisationId, input.ownerUserId);
      const fields: string[] = [];
      const values: unknown[] = [];
      const add = (column: string, value: unknown, cast = "") => {
        values.push(value);
        fields.push(`${column} = $${values.length}${cast}`);
      };
      if (input.divisionId !== undefined) add("division_id", input.divisionId);
      if (input.contactName !== undefined) add("contact_name", input.contactName);
      if (input.contactEmail !== undefined) add("contact_email", input.contactEmail);
      if (input.contactPhone !== undefined) add("contact_phone", input.contactPhone);
      if (input.subject !== undefined) add("subject", input.subject);
      if (input.source !== undefined) add("source", input.source);
      if (input.status !== undefined) add("status", input.status);
      if (input.ownerUserId !== undefined) add("owner_user_id", input.ownerUserId, "::uuid");
      if (input.nextActionAt !== undefined) add("next_action_at", input.nextActionAt, "::timestamptz");
      values.push(enquiryId, scope.organisationId);
      const updated = await tx.query<EnquiryRow>(
        `UPDATE enquiries SET ${fields.join(", ")}, updated_at = now()
         WHERE id = $${values.length - 1}::uuid AND organisation_id = $${values.length}::uuid
         RETURNING ${COLUMNS}`,
        values,
      );
      await tx.query(
        `INSERT INTO audit_events
          (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'crm.enquiry.updated', 'enquiry', $4, 'success', $5, $6::jsonb)`,
        [this.uuid(), scope.organisationId, actorId, enquiryId, this.uuid(),
          JSON.stringify({ changedFields: Object.keys(input), status: input.status ?? locked.rows[0].status })],
      );
      return updated.rows[0] ? mapEnquiry(updated.rows[0]) : null;
    });
  }
}
