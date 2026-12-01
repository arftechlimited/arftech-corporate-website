import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { CrmAccessScope, CrmRepository, CrmMasterRepository, CreateEnquiry, UpdateEnquiry, CreateCrmAccount, CreateCrmContact, CreateCrmActivity, UpdateCrmAccount, UpdateCrmContact, UpdateCrmActivity, CreateSupportTicket, UpdateSupportTicket, CreateSupportCommunication, CreateSupportFeedback } from "./contracts.js";

interface UserRow { id: string }
interface EnquiryRow {
  id: string; reference_code: string; division_id: string | null;
  contact_name: string; contact_email: string | null; contact_phone: string | null;
  subject: string; source: string | null; customer_message: string; urgency: "urgent" | "normal"; purpose: "booking" | "discussion" | "demo" | "advice";
  status: "new" | "qualified" | "proposal" | "won" | "lost" | "closed";
  owner_user_id: string | null; next_action_at: Date | string | null;
}
const mapEnquiry = (r: EnquiryRow) => ({
  id: r.id, referenceCode: r.reference_code, divisionId: r.division_id,
  contactName: r.contact_name, contactEmail: r.contact_email,
  contactPhone: r.contact_phone, subject: r.subject, source: r.source,
  customerMessage: r.customer_message, urgency: r.urgency, purpose: r.purpose,
  status: r.status, ownerUserId: r.owner_user_id,
  nextActionAt: r.next_action_at ? new Date(r.next_action_at).toISOString() : null,
});
const COLUMNS = `id, reference_code, division_id, contact_name, contact_email,
  contact_phone, subject, source, customer_message, urgency, purpose, status, owner_user_id, next_action_at`;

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
export class PostgresCrmRepository implements CrmRepository, CrmMasterRepository {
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
              OR e.owner_user_id = u.id OR e.source = 'website_product_catalogue')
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

  async listAccounts(scope: CrmAccessScope, divisionId?: string) {
    const result = await this.db.query<any>(
      `SELECT a.id, a.division_id, a.account_type, a.legal_name, a.display_name, a.website,
              a.industry, a.status, a.source, a.owner_user_id, a.created_at, a.updated_at
       FROM crm_accounts a
       JOIN organisation_memberships m ON m.organisation_id = a.organisation_id
       JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
       JOIN organisations o ON o.id = a.organisation_id AND o.status = 'active'
       WHERE a.organisation_id = $1::uuid AND u.identity_subject = $2
         AND m.membership_status = 'active'
         AND ($3::text IS NULL OR a.division_id = $3)
         AND ($4::boolean = true OR a.division_id = ANY($5::text[]) OR a.owner_user_id = u.id)
       ORDER BY a.updated_at DESC LIMIT 200`,
      [scope.organisationId, scope.actorSubject, divisionId ?? null, scope.organisationWide, scope.divisionIds],
    );
    return result.rows.map((r) => ({
      id:r.id, divisionId:r.division_id, accountType:r.account_type, legalName:r.legal_name,
      displayName:r.display_name, website:r.website, industry:r.industry, status:r.status,
      source:r.source, ownerUserId:r.owner_user_id, createdAt:new Date(r.created_at).toISOString(),
      updatedAt:new Date(r.updated_at).toISOString(),
    }));
  }

  async createAccount(scope: CrmAccessScope, input: CreateCrmAccount) {
    if (input.divisionId && !scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) throw new Error("division_scope_denied");
    return this.db.transaction(async (tx) => {
      const actorId = await activeActor(tx, scope);
      if (input.divisionId) {
        const d = await tx.query("SELECT id FROM divisions WHERE id=$1 AND is_active=true",[input.divisionId]);
        if (!d.rows[0]) throw new Error("active_division_required");
      }
      await validateOwner(tx, scope.organisationId, input.ownerUserId);
      const id=this.uuid();
      const r=await tx.query<any>(
        `INSERT INTO crm_accounts
         (id,organisation_id,division_id,account_type,legal_name,display_name,website,industry,source,owner_user_id,notes)
         VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10::uuid,$11)
         RETURNING id,division_id,account_type,legal_name,display_name,website,industry,status,source,owner_user_id,created_at,updated_at`,
        [id,scope.organisationId,input.divisionId??null,input.accountType,input.legalName,input.displayName??null,
         input.website??null,input.industry??null,input.source??null,input.ownerUserId??actorId,input.notes??null]);
      await tx.query(
        `INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.account.created','crm_account',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({divisionId:input.divisionId??null,accountType:input.accountType})]);
      const a=r.rows[0]; return {id:a.id,divisionId:a.division_id,accountType:a.account_type,legalName:a.legal_name,
        displayName:a.display_name,website:a.website,industry:a.industry,status:a.status,source:a.source,
        ownerUserId:a.owner_user_id,createdAt:new Date(a.created_at).toISOString(),updatedAt:new Date(a.updated_at).toISOString()};
    });
  }

  async listContacts(scope: CrmAccessScope, accountId?: string) {
    const r=await this.db.query<any>(
      `SELECT c.id,c.account_id,c.first_name,c.last_name,c.job_title,c.email,c.phone,c.is_primary,c.status,c.owner_user_id,c.created_at
       FROM crm_contacts c JOIN organisation_memberships m ON m.organisation_id=c.organisation_id
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       JOIN organisations o ON o.id=c.organisation_id AND o.status='active'
       LEFT JOIN crm_accounts a ON a.id=c.account_id AND a.organisation_id=c.organisation_id
       WHERE c.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
         AND ($3::uuid IS NULL OR c.account_id=$3::uuid)
         AND ($4::boolean=true OR a.division_id=ANY($5::text[]) OR c.owner_user_id=u.id)
       ORDER BY c.created_at DESC LIMIT 200`,
      [scope.organisationId,scope.actorSubject,accountId??null,scope.organisationWide,scope.divisionIds]);
    return r.rows.map((c)=>({id:c.id,accountId:c.account_id,firstName:c.first_name,lastName:c.last_name,
      jobTitle:c.job_title,email:c.email,phone:c.phone,isPrimary:c.is_primary,status:c.status,
      ownerUserId:c.owner_user_id,createdAt:new Date(c.created_at).toISOString()}));
  }

  async createContact(scope: CrmAccessScope, input: CreateCrmContact) {
    return this.db.transaction(async(tx)=>{
      const actorId=await activeActor(tx,scope);
      if(input.accountId){
        const a=await tx.query<any>(
          `SELECT id,division_id FROM crm_accounts WHERE id=$1::uuid AND organisation_id=$2::uuid
           AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR SHARE`,
          [input.accountId,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
        if(!a.rows[0]) throw new Error("crm_account_not_found_or_forbidden");
      }
      await validateOwner(tx,scope.organisationId,input.ownerUserId);
      const id=this.uuid();
      const r=await tx.query<any>(
        `INSERT INTO crm_contacts (id,organisation_id,account_id,first_name,last_name,job_title,email,phone,is_primary,owner_user_id)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8,$9,$10::uuid)
         RETURNING id,account_id,first_name,last_name,job_title,email,phone,is_primary,status,owner_user_id,created_at`,
        [id,scope.organisationId,input.accountId??null,input.firstName,input.lastName??null,input.jobTitle??null,
         input.email??null,input.phone??null,input.isPrimary??false,input.ownerUserId??actorId]);
      await tx.query(
        `INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.contact.created','crm_contact',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({accountId:input.accountId??null})]);
      const c=r.rows[0];return {id:c.id,accountId:c.account_id,firstName:c.first_name,lastName:c.last_name,
        jobTitle:c.job_title,email:c.email,phone:c.phone,isPrimary:c.is_primary,status:c.status,
        ownerUserId:c.owner_user_id,createdAt:new Date(c.created_at).toISOString()};
    });
  }

  async findContactDuplicates(scope: CrmAccessScope, email?: string, phone?: string) {
    const normalizedEmail=email?.trim().toLowerCase()||null;
    const normalizedPhone=phone?.replace(/[^0-9+]/g,"")||null;
    if(!normalizedEmail&&!normalizedPhone) throw new Error("email_or_phone_required");
    const r=await this.db.query<any>(
      `SELECT c.id,c.account_id,c.first_name,c.last_name,c.email,c.phone,
              CASE WHEN $3::text IS NOT NULL AND c.email_normalized=$3 THEN 'email'
                   WHEN $4::text IS NOT NULL AND c.phone_normalized=$4 THEN 'phone' END AS match_type
       FROM crm_contacts c JOIN organisation_memberships m ON m.organisation_id=c.organisation_id
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       LEFT JOIN crm_accounts a ON a.id=c.account_id AND a.organisation_id=c.organisation_id
       WHERE c.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
         AND (($3::text IS NOT NULL AND c.email_normalized=$3) OR ($4::text IS NOT NULL AND c.phone_normalized=$4))
         AND ($5::boolean=true OR a.division_id=ANY($6::text[]) OR c.owner_user_id=u.id)
       ORDER BY c.created_at DESC LIMIT 20`,
      [scope.organisationId,scope.actorSubject,normalizedEmail,normalizedPhone,scope.organisationWide,scope.divisionIds]);
    return r.rows.map(c=>({id:c.id,accountId:c.account_id,firstName:c.first_name,lastName:c.last_name,
      email:c.email,phone:c.phone,matchType:c.match_type}));
  }

  async listActivities(scope: CrmAccessScope, accountId?: string, contactId?: string, filters: { ownerUserId?: string; overdue?: boolean; divisionId?: string; enquiryId?: string } = {}) {
    const r=await this.db.query<any>(
      `SELECT x.id,x.division_id,x.enquiry_id,x.account_id,x.contact_id,x.activity_type,x.subject,x.description,x.outcome,
              x.due_at,x.completed_at,x.owner_user_id,x.created_by_user_id,x.created_at
       FROM crm_activities x JOIN organisation_memberships m ON m.organisation_id=x.organisation_id
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       JOIN organisations o ON o.id=x.organisation_id AND o.status='active'
       LEFT JOIN crm_accounts a ON a.id=x.account_id AND a.organisation_id=x.organisation_id
       WHERE x.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
         AND ($3::uuid IS NULL OR x.account_id=$3::uuid) AND ($4::uuid IS NULL OR x.contact_id=$4::uuid)
         AND ($5::boolean=true OR x.division_id=ANY($6::text[]) OR x.owner_user_id=u.id)
         AND ($7::uuid IS NULL OR x.owner_user_id=$7::uuid)
         AND ($8::boolean IS NULL OR ($8=true AND x.due_at<now() AND x.completed_at IS NULL) OR ($8=false))
         AND ($9::text IS NULL OR x.division_id=$9::text)
         AND ($10::uuid IS NULL OR x.enquiry_id=$10::uuid)
       ORDER BY x.created_at DESC LIMIT 200`,
      [scope.organisationId,scope.actorSubject,accountId??null,contactId??null,scope.organisationWide,scope.divisionIds,
       filters.ownerUserId??null,filters.overdue??null,filters.divisionId??null,filters.enquiryId??null]);
    return r.rows.map(x=>({id:x.id,divisionId:x.division_id,enquiryId:x.enquiry_id,accountId:x.account_id,contactId:x.contact_id,
      activityType:x.activity_type,subject:x.subject,description:x.description,outcome:x.outcome,
      dueAt:x.due_at?new Date(x.due_at).toISOString():null,completedAt:x.completed_at?new Date(x.completed_at).toISOString():null,
      ownerUserId:x.owner_user_id,createdByUserId:x.created_by_user_id,createdAt:new Date(x.created_at).toISOString()}));
  }

  async listFollowUps(scope: CrmAccessScope, divisionId?: string, ownerUserId?: string) {
    const r = await this.db.query<any>(
      `SELECT x.id,x.division_id,x.enquiry_id,x.account_id,x.contact_id,x.activity_type,x.subject,x.description,x.outcome,
              x.due_at,x.completed_at,x.owner_user_id,x.created_by_user_id,x.created_at
       FROM crm_activities x
       JOIN organisation_memberships m ON m.organisation_id=x.organisation_id
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       JOIN organisations o ON o.id=x.organisation_id AND o.status='active'
       WHERE x.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
         AND x.completed_at IS NULL AND x.due_at IS NOT NULL
         AND x.due_at <= now() + interval '7 days'
         AND ($3::boolean=true OR x.division_id=ANY($4::text[]) OR x.owner_user_id=u.id)
         AND ($5::text IS NULL OR x.division_id=$5::text)
         AND ($6::uuid IS NULL OR x.owner_user_id=$6::uuid)
       ORDER BY CASE WHEN x.due_at < now() THEN 0 ELSE 1 END, x.due_at ASC
       LIMIT 100`,
      [scope.organisationId,scope.actorSubject,scope.organisationWide,scope.divisionIds,divisionId??null,ownerUserId??null],
    );
    return r.rows.map(x=>({id:x.id,divisionId:x.division_id,enquiryId:x.enquiry_id??null,accountId:x.account_id,contactId:x.contact_id,
      activityType:x.activity_type,subject:x.subject,description:x.description,outcome:x.outcome,
      dueAt:x.due_at?new Date(x.due_at).toISOString():null,completedAt:null,
      ownerUserId:x.owner_user_id,createdByUserId:x.created_by_user_id,createdAt:new Date(x.created_at).toISOString()}));
  }

  async getActivitySummary(scope: CrmAccessScope, divisionId?: string) {
    const r = await this.db.query<any>(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE x.completed_at IS NULL)::int AS open,
         count(*) FILTER (WHERE x.completed_at IS NULL AND x.due_at < now())::int AS overdue,
         count(*) FILTER (WHERE x.completed_at IS NOT NULL)::int AS completed,
         count(*) FILTER (WHERE x.completed_at IS NULL AND x.due_at >= now() AND x.due_at < now() + interval '7 days')::int AS due_next_7_days
       FROM crm_activities x
       JOIN organisation_memberships m ON m.organisation_id=x.organisation_id
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       JOIN organisations o ON o.id=x.organisation_id AND o.status='active'
       WHERE x.organisation_id=$1::uuid AND u.identity_subject=$2 AND m.membership_status='active'
         AND ($3::boolean=true OR x.division_id=ANY($4::text[]) OR x.owner_user_id=u.id)
         AND ($5::text IS NULL OR x.division_id=$5::text)`,
      [scope.organisationId, scope.actorSubject, scope.organisationWide, scope.divisionIds, divisionId??null],
    );
    const row=r.rows[0] ?? {};
    return {
      total: Number(row.total ?? 0), open: Number(row.open ?? 0),
      overdue: Number(row.overdue ?? 0), completed: Number(row.completed ?? 0),
      dueNext7Days: Number(row.due_next_7_days ?? 0),
    };
  }

  async createActivity(scope: CrmAccessScope, input: CreateCrmActivity) {
    if(!input.accountId&&!input.contactId&&!input.enquiryId) throw new Error("crm_activity_target_required");
    if(input.divisionId&&!scope.organisationWide&&!scope.divisionIds.includes(input.divisionId)) throw new Error("division_scope_denied");
    return this.db.transaction(async(tx)=>{
      const actorId=await activeActor(tx,scope);
      let resolvedDivisionId=input.divisionId??null;
      if(input.enquiryId){
        const e=await tx.query<any>(`SELECT id,division_id FROM enquiries WHERE id=$1::uuid AND organisation_id=$2::uuid
          AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR SHARE`,
          [input.enquiryId,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
        if(!e.rows[0]) throw new Error("crm_enquiry_not_found_or_forbidden");
        if(input.divisionId && e.rows[0].division_id && input.divisionId!==e.rows[0].division_id) throw new Error("crm_enquiry_division_mismatch");
        resolvedDivisionId=input.divisionId??e.rows[0].division_id??null;
      }
      if(input.accountId){
        const a=await tx.query<any>(
          `SELECT id FROM crm_accounts WHERE id=$1::uuid AND organisation_id=$2::uuid
           AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR SHARE`,
          [input.accountId,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
        if(!a.rows[0]) throw new Error("crm_account_not_found_or_forbidden");
      }
      if(input.contactId){
        const c=await tx.query<any>(
          `SELECT id,account_id FROM crm_contacts WHERE id=$1::uuid AND organisation_id=$2::uuid
           AND ($3::boolean=true OR owner_user_id=$4::uuid OR EXISTS
             (SELECT 1 FROM crm_accounts a WHERE a.id=crm_contacts.account_id AND a.organisation_id=crm_contacts.organisation_id AND a.division_id=ANY($5::text[]))) FOR SHARE`,
          [input.contactId,scope.organisationId,scope.organisationWide,actorId,scope.divisionIds]);
        if(!c.rows[0]) throw new Error("crm_contact_not_found_or_forbidden");
        if(input.accountId && c.rows[0].account_id !== input.accountId) throw new Error("crm_contact_account_mismatch");
      }
      await validateOwner(tx,scope.organisationId,input.ownerUserId);
      const id=this.uuid();
      const r=await tx.query<any>(
        `INSERT INTO crm_activities (id,organisation_id,division_id,enquiry_id,account_id,contact_id,activity_type,subject,description,outcome,due_at,owner_user_id,created_by_user_id)
         VALUES ($1::uuid,$2::uuid,$3,$4::uuid,$5::uuid,$6::uuid,$7,$8,$9,$10,$11::timestamptz,$12::uuid,$13::uuid)
         RETURNING id,division_id,enquiry_id,account_id,contact_id,activity_type,subject,description,outcome,due_at,completed_at,owner_user_id,created_by_user_id,created_at`,
        [id,scope.organisationId,resolvedDivisionId,input.enquiryId??null,input.accountId??null,input.contactId??null,input.activityType,
         input.subject,input.description??null,input.outcome??null,input.dueAt??null,input.ownerUserId??actorId,actorId]);
      await tx.query(
        `INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
         VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.activity.created','crm_activity',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({activityType:input.activityType,enquiryId:input.enquiryId??null,accountId:input.accountId??null,contactId:input.contactId??null})]);
      const x=r.rows[0];
      if (x.owner_user_id && x.owner_user_id !== actorId) {
        await tx.query(
          `INSERT INTO user_notifications
            (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'crm_assignment','CRM follow-up assigned to you',$4,'crm_activity',$5::uuid,$6)`,
          [this.uuid(),scope.organisationId,x.owner_user_id,`You have a new follow-up: ${x.subject}`,
            id,`crm-assignment:${id}:${this.uuid()}`],
        );
      }
      return {id:x.id,divisionId:x.division_id,enquiryId:x.enquiry_id,accountId:x.account_id,contactId:x.contact_id,
        activityType:x.activity_type,subject:x.subject,description:x.description,outcome:x.outcome,
        dueAt:x.due_at?new Date(x.due_at).toISOString():null,completedAt:null,ownerUserId:x.owner_user_id,
        createdByUserId:x.created_by_user_id,createdAt:new Date(x.created_at).toISOString()};
    });
  }

  async updateAccount(scope: CrmAccessScope, id: string, input: UpdateCrmAccount) {
    if (input.divisionId && !scope.organisationWide && !scope.divisionIds.includes(input.divisionId)) throw new Error("division_scope_denied");
    return this.db.transaction(async tx => {
      const actorId = await activeActor(tx, scope);
      const locked = await tx.query<any>(
        `SELECT id FROM crm_accounts WHERE id=$1::uuid AND organisation_id=$2::uuid
         AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR UPDATE`,
        [id, scope.organisationId, scope.organisationWide, scope.divisionIds, actorId]);
      if (!locked.rows[0]) return null;
      if (input.divisionId) {
        const d=await tx.query("SELECT id FROM divisions WHERE id=$1 AND is_active=true",[input.divisionId]);
        if(!d.rows[0]) throw new Error("active_division_required");
      }
      if(input.ownerUserId!==undefined) await validateOwner(tx,scope.organisationId,input.ownerUserId);
      const columns: Record<string,string>={divisionId:"division_id",accountType:"account_type",legalName:"legal_name",displayName:"display_name",website:"website",industry:"industry",status:"status",source:"source",ownerUserId:"owner_user_id",notes:"notes"};
      const values:unknown[]=[]; const sets:string[]=[];
      for(const [key,column] of Object.entries(columns)) if((input as any)[key]!==undefined){values.push((input as any)[key]);sets.push(`${column}=$${values.length}${key==="ownerUserId"?"::uuid":""}`);}
      values.push(id,scope.organisationId);
      const q=await tx.query<any>(`UPDATE crm_accounts SET ${sets.join(",")},updated_at=now() WHERE id=$${values.length-1}::uuid AND organisation_id=$${values.length}::uuid
        RETURNING id,division_id,account_type,legal_name,display_name,website,industry,status,source,owner_user_id,created_at,updated_at`,values);
      await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.account.updated','crm_account',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({changedFields:Object.keys(input)})]);
      const a=q.rows[0];return a?{id:a.id,divisionId:a.division_id,accountType:a.account_type,legalName:a.legal_name,
        displayName:a.display_name,website:a.website,industry:a.industry,status:a.status,source:a.source,
        ownerUserId:a.owner_user_id,createdAt:new Date(a.created_at).toISOString(),updatedAt:new Date(a.updated_at).toISOString()}:null;
    });
  }

  async updateContact(scope: CrmAccessScope, id: string, input: UpdateCrmContact) {
    return this.db.transaction(async tx => {
      const actorId=await activeActor(tx,scope);
      const locked=await tx.query<any>(
        `SELECT c.id,c.account_id FROM crm_contacts c LEFT JOIN crm_accounts a
         ON a.id=c.account_id AND a.organisation_id=c.organisation_id
         WHERE c.id=$1::uuid AND c.organisation_id=$2::uuid
         AND ($3::boolean=true OR a.division_id=ANY($4::text[]) OR c.owner_user_id=$5::uuid) FOR UPDATE OF c`,
        [id,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
      if(!locked.rows[0]) return null;
      if(input.accountId){
        const a=await tx.query<any>(`SELECT id FROM crm_accounts WHERE id=$1::uuid AND organisation_id=$2::uuid
          AND ($3::boolean=true OR division_id=ANY($4::text[]) OR owner_user_id=$5::uuid) FOR SHARE`,
          [input.accountId,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
        if(!a.rows[0]) throw new Error("crm_account_not_found_or_forbidden");
      }
      if(input.ownerUserId!==undefined) await validateOwner(tx,scope.organisationId,input.ownerUserId);
      const columns:Record<string,string>={accountId:"account_id",firstName:"first_name",lastName:"last_name",jobTitle:"job_title",email:"email",phone:"phone",isPrimary:"is_primary",status:"status",ownerUserId:"owner_user_id"};
      const values:unknown[]=[];const sets:string[]=[];
      for(const [key,column] of Object.entries(columns))if((input as any)[key]!==undefined){values.push((input as any)[key]);sets.push(`${column}=$${values.length}${key==="accountId"||key==="ownerUserId"?"::uuid":""}`);}
      values.push(id,scope.organisationId);
      const updated=await tx.query<any>(`UPDATE crm_contacts SET ${sets.join(",")} WHERE id=$${values.length-1}::uuid AND organisation_id=$${values.length}::uuid
        RETURNING id,account_id,first_name,last_name,job_title,email,phone,is_primary,status,owner_user_id,created_at`,values);
      await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.contact.updated','crm_contact',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({changedFields:Object.keys(input)})]);
      const x=updated.rows[0];return {id:x.id,accountId:x.account_id,firstName:x.first_name,lastName:x.last_name,jobTitle:x.job_title,email:x.email,phone:x.phone,isPrimary:x.is_primary,status:x.status,ownerUserId:x.owner_user_id,createdAt:new Date(x.created_at).toISOString()};
    });
  }

  async updateActivity(scope: CrmAccessScope, id: string, input: UpdateCrmActivity) {
    return this.db.transaction(async tx => {
      const actorId=await activeActor(tx,scope);
      const locked=await tx.query<any>(
        `SELECT x.id,x.division_id,x.owner_user_id FROM crm_activities x
         WHERE x.id=$1::uuid AND x.organisation_id=$2::uuid
         AND ($3::boolean=true OR x.division_id=ANY($4::text[]) OR x.owner_user_id=$5::uuid) FOR UPDATE`,
        [id,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
      if(!locked.rows[0]) return null;
      if(input.ownerUserId!==undefined) await validateOwner(tx,scope.organisationId,input.ownerUserId);
      const sets:string[]=[];const values:unknown[]=[];
      if(input.outcome!==undefined){values.push(input.outcome);sets.push(`outcome=$${values.length}`);}
      if(input.dueAt!==undefined){values.push(input.dueAt);sets.push(`due_at=$${values.length}::timestamptz`);}
      if(input.ownerUserId!==undefined){values.push(input.ownerUserId);sets.push(`owner_user_id=$${values.length}::uuid`);}
      if(input.completed!==undefined) sets.push(input.completed ? "completed_at=COALESCE(completed_at,now())" : "completed_at=NULL");
      values.push(id,scope.organisationId);
      const updated=await tx.query<any>(`UPDATE crm_activities SET ${sets.join(",")} WHERE id=$${values.length-1}::uuid AND organisation_id=$${values.length}::uuid
        RETURNING id,division_id,enquiry_id,account_id,contact_id,activity_type,subject,description,outcome,due_at,completed_at,owner_user_id,created_by_user_id,created_at`,values);
      await tx.query(`INSERT INTO audit_events (id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
        VALUES ($1::uuid,$2::uuid,$3::uuid,'crm.activity.updated','crm_activity',$4,'success',$5,$6::jsonb)`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({changedFields:Object.keys(input),completed:input.completed??null})]);
      const x=updated.rows[0];
      if(input.ownerUserId!==undefined && x.owner_user_id && x.owner_user_id!==locked.rows[0].owner_user_id && x.owner_user_id!==actorId){
        await tx.query(
          `INSERT INTO user_notifications
            (id,organisation_id,recipient_user_id,event_type,title,body,resource_type,resource_id,dedupe_key)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'crm_assignment','CRM follow-up assigned to you',$4,'crm_activity',$5::uuid,$6)`,
          [this.uuid(),scope.organisationId,x.owner_user_id,`You have a new follow-up: ${x.subject}`,
            id,`crm-assignment:${id}:${this.uuid()}`],
        );
      }
      return {id:x.id,divisionId:x.division_id,enquiryId:x.enquiry_id??null,accountId:x.account_id,contactId:x.contact_id,activityType:x.activity_type,subject:x.subject,description:x.description,outcome:x.outcome,dueAt:x.due_at?new Date(x.due_at).toISOString():null,completedAt:x.completed_at?new Date(x.completed_at).toISOString():null,ownerUserId:x.owner_user_id,createdByUserId:x.created_by_user_id,createdAt:new Date(x.created_at).toISOString()};
    });
  }
  async listSupportTickets(scope: CrmAccessScope) {
    const result=await this.db.query<any>(
      \`SELECT t.* FROM crm_support_tickets t
       JOIN organisations o ON o.id=t.organisation_id AND o.status='active'
       JOIN organisation_memberships m ON m.organisation_id=t.organisation_id AND m.membership_status='active'
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       WHERE t.organisation_id=$1::uuid AND u.identity_subject=$2
         AND ($3::boolean=true OR t.division_id=ANY($4::text[]) OR t.assigned_to_user_id=u.id OR t.created_by_user_id=u.id)
       ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
         t.updated_at DESC LIMIT 200\`,
      [scope.organisationId,scope.actorSubject,scope.organisationWide,scope.divisionIds]);
    return result.rows.map((x:any)=>({id:x.id,ticketNumber:x.ticket_number,divisionId:x.division_id,category:x.category,
      subject:x.subject,description:x.description,customerName:x.customer_name,customerEmail:x.customer_email,
      customerPhone:x.customer_phone,priority:x.priority,status:x.status,assignedToUserId:x.assigned_to_user_id,
      resolution:x.resolution,createdAt:new Date(x.created_at).toISOString(),updatedAt:new Date(x.updated_at).toISOString()}));
  }
  async createSupportTicket(scope: CrmAccessScope,input:CreateSupportTicket) {
    if(input.divisionId&&!scope.organisationWide&&!scope.divisionIds.includes(input.divisionId))throw new Error("division_scope_denied");
    return this.db.transaction(async tx=>{
      const actorId=await activeActor(tx,scope);
      if(input.assignedToUserId)await validateOwner(tx,scope.organisationId,input.assignedToUserId);
      const id=this.uuid(),ticketNumber="ARF-SD-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+this.uuid().slice(0,6).toUpperCase();
      const q=await tx.query<any>(\`INSERT INTO crm_support_tickets(id,organisation_id,division_id,ticket_number,category,subject,description,
        customer_name,customer_email,customer_phone,priority,assigned_to_user_id,created_by_user_id)
        VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::uuid,$13::uuid) RETURNING *\`,
        [id,scope.organisationId,input.divisionId??null,ticketNumber,input.category,input.subject,input.description,input.customerName,
         input.customerEmail??null,input.customerPhone??null,input.priority,input.assignedToUserId??null,actorId]);
      await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
        VALUES($1::uuid,$2::uuid,$3::uuid,'crm.support_ticket.created','crm_support_ticket',$4,'success',$5,$6::jsonb)\`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({ticketNumber,category:input.category,priority:input.priority})]);
      const x=q.rows[0];return {id:x.id,ticketNumber:x.ticket_number,divisionId:x.division_id,category:x.category,subject:x.subject,
        description:x.description,customerName:x.customer_name,customerEmail:x.customer_email,customerPhone:x.customer_phone,
        priority:x.priority,status:x.status,assignedToUserId:x.assigned_to_user_id,resolution:x.resolution,
        createdAt:new Date(x.created_at).toISOString(),updatedAt:new Date(x.updated_at).toISOString()};
    });
  }
  async updateSupportTicket(scope:CrmAccessScope,id:string,input:UpdateSupportTicket) {
    return this.db.transaction(async tx=>{
      const actorId=await activeActor(tx,scope);
      const locked=await tx.query<any>(\`SELECT id,status,resolution FROM crm_support_tickets WHERE id=$1::uuid AND organisation_id=$2::uuid
        AND ($3::boolean=true OR division_id=ANY($4::text[]) OR assigned_to_user_id=$5::uuid OR created_by_user_id=$5::uuid) FOR UPDATE\`,
        [id,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
      if(!locked.rows[0])return null;
      if(locked.rows[0].status==="closed"&&input.status&&input.status!=="closed")throw new Error("support_ticket_closed");
      if(input.assignedToUserId)await validateOwner(tx,scope.organisationId,input.assignedToUserId);
      if(input.status==="resolved"&&!((input.resolution??locked.rows[0].resolution)||"").trim())throw new Error("support_ticket_resolution_required");
      const sets:string[]=[],values:unknown[]=[];
      for(const [key,col] of [["status","status"],["priority","priority"],["assignedToUserId","assigned_to_user_id"],["resolution","resolution"]] as const){
        if((input as any)[key]!==undefined){values.push((input as any)[key]);sets.push(\`\${col}=$\${values.length}\${key==="assignedToUserId"?"::uuid":""}\`);}
      }
      sets.push("updated_at=now()");values.push(id,scope.organisationId);
      const q=await tx.query<any>(\`UPDATE crm_support_tickets SET \${sets.join(",")} WHERE id=$\${values.length-1}::uuid AND organisation_id=$\${values.length}::uuid RETURNING *\`,values);
      await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
        VALUES($1::uuid,$2::uuid,$3::uuid,'crm.support_ticket.updated','crm_support_ticket',$4,'success',$5,$6::jsonb)\`,
        [this.uuid(),scope.organisationId,actorId,id,this.uuid(),JSON.stringify({changedFields:Object.keys(input),status:input.status??null,priority:input.priority??null})]);
      const x=q.rows[0];return {id:x.id,ticketNumber:x.ticket_number,divisionId:x.division_id,category:x.category,subject:x.subject,
        description:x.description,customerName:x.customer_name,customerEmail:x.customer_email,customerPhone:x.customer_phone,
        priority:x.priority,status:x.status,assignedToUserId:x.assigned_to_user_id,resolution:x.resolution,
        createdAt:new Date(x.created_at).toISOString(),updatedAt:new Date(x.updated_at).toISOString()};
    });
  }

  async listSupportCommunications(scope:CrmAccessScope,ticketId:string) {
    const result=await this.db.query<any>(
      \`SELECT c.* FROM crm_support_communications c
       JOIN crm_support_tickets t ON t.id=c.ticket_id AND t.organisation_id=c.organisation_id
       JOIN organisations o ON o.id=t.organisation_id AND o.status='active'
       JOIN organisation_memberships m ON m.organisation_id=t.organisation_id AND m.membership_status='active'
       JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
       WHERE c.ticket_id=$1::uuid AND c.organisation_id=$2::uuid AND u.identity_subject=$3
         AND ($4::boolean=true OR t.division_id=ANY($5::text[]) OR t.assigned_to_user_id=u.id OR t.created_by_user_id=u.id)
       ORDER BY c.occurred_at DESC,c.created_at DESC LIMIT 200\`,
      [ticketId,scope.organisationId,scope.actorSubject,scope.organisationWide,scope.divisionIds]);
    return result.rows.map((x:any)=>({id:x.id,ticketId:x.ticket_id,channel:x.channel,direction:x.direction,
      subject:x.subject,message:x.message,occurredAt:new Date(x.occurred_at).toISOString(),
      loggedAt:new Date(x.created_at).toISOString(),loggedByUserId:x.created_by_user_id}));
  }

  async createSupportCommunication(scope:CrmAccessScope,ticketId:string,input:CreateSupportCommunication) {
    return this.db.transaction(async tx=>{
      const actorId=await activeActor(tx,scope);
      const ticket=await tx.query<any>(
        \`SELECT id FROM crm_support_tickets WHERE id=$1::uuid AND organisation_id=$2::uuid
         AND ($3::boolean=true OR division_id=ANY($4::text[]) OR assigned_to_user_id=$5::uuid OR created_by_user_id=$5::uuid)
         FOR UPDATE\`,
        [ticketId,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
      if(!ticket.rows[0])return null;
      const id=this.uuid();
      const q=await tx.query<any>(
        \`INSERT INTO crm_support_communications(id,organisation_id,ticket_id,channel,direction,subject,message,occurred_at,created_by_user_id)
         VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,COALESCE($8::timestamptz,now()),$9::uuid) RETURNING *\`,
        [id,scope.organisationId,ticketId,input.channel,input.direction,input.subject??null,input.message,input.occurredAt??null,actorId]);
      await tx.query(\`UPDATE crm_support_tickets SET updated_at=now() WHERE id=$1::uuid AND organisation_id=$2::uuid\`,[ticketId,scope.organisationId]);
      await tx.query(\`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata)
        VALUES($1::uuid,$2::uuid,$3::uuid,'crm.support_communication.logged','crm_support_ticket',$4,'success',$5,$6::jsonb)\`,
        [this.uuid(),scope.organisationId,actorId,ticketId,this.uuid(),JSON.stringify({channel:input.channel,direction:input.direction})]);
      const x=q.rows[0];return {id:x.id,ticketId:x.ticket_id,channel:x.channel,direction:x.direction,subject:x.subject,
        message:x.message,occurredAt:new Date(x.occurred_at).toISOString(),loggedAt:new Date(x.created_at).toISOString(),loggedByUserId:x.created_by_user_id};
    });
  }
  async listSupportFeedback(scope:CrmAccessScope) {
    const result=await this.db.query<any>(`SELECT f.*,t.ticket_number FROM crm_support_feedback f JOIN crm_support_tickets t ON t.id=f.ticket_id AND t.organisation_id=f.organisation_id JOIN organisations o ON o.id=f.organisation_id AND o.status='active' JOIN organisation_memberships m ON m.organisation_id=f.organisation_id AND m.membership_status='active' JOIN platform_users u ON u.id=m.user_id AND u.is_active=true WHERE f.organisation_id=$1::uuid AND u.identity_subject=$2 AND ($3::boolean=true OR t.division_id=ANY($4::text[]) OR t.assigned_to_user_id=u.id OR t.created_by_user_id=u.id) ORDER BY f.received_at DESC LIMIT 300`,[scope.organisationId,scope.actorSubject,scope.organisationWide,scope.divisionIds]);
    return result.rows.map((x:any)=>({id:x.id,ticketId:x.ticket_id,ticketNumber:x.ticket_number,rating:x.rating,category:x.category,customerName:x.customer_name,comment:x.comment,receivedAt:new Date(x.received_at).toISOString(),recordedAt:new Date(x.created_at).toISOString(),recordedByUserId:x.created_by_user_id}));
  }
  async createSupportFeedback(scope:CrmAccessScope,ticketId:string,input:CreateSupportFeedback) {
    return this.db.transaction(async tx=>{
      const actorId=await activeActor(tx,scope);
      const ticket=await tx.query<any>(`SELECT id,ticket_number,status FROM crm_support_tickets WHERE id=$1::uuid AND organisation_id=$2::uuid AND ($3::boolean=true OR division_id=ANY($4::text[]) OR assigned_to_user_id=$5::uuid OR created_by_user_id=$5::uuid) FOR UPDATE`,[ticketId,scope.organisationId,scope.organisationWide,scope.divisionIds,actorId]);
      if(!ticket.rows[0])return null;
      if(!['resolved','closed'].includes(ticket.rows[0].status))throw new Error('support_feedback_ticket_not_completed');
      const id=this.uuid();
      const q=await tx.query<any>(`INSERT INTO crm_support_feedback(id,organisation_id,ticket_id,rating,category,customer_name,comment,received_at,created_by_user_id) VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,COALESCE($8::timestamptz,now()),$9::uuid) RETURNING *`,[id,scope.organisationId,ticketId,input.rating,input.category,input.customerName,input.comment??null,input.receivedAt??null,actorId]);
      await tx.query(`INSERT INTO audit_events(id,organisation_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata) VALUES($1::uuid,$2::uuid,$3::uuid,'crm.support_feedback.recorded','crm_support_ticket',$4,'success',$5,$6::jsonb)`,[this.uuid(),scope.organisationId,actorId,ticketId,this.uuid(),JSON.stringify({rating:input.rating,category:input.category})]);
      const x=q.rows[0];return {id:x.id,ticketId:x.ticket_id,ticketNumber:ticket.rows[0].ticket_number,rating:x.rating,category:x.category,customerName:x.customer_name,comment:x.comment,receivedAt:new Date(x.received_at).toISOString(),recordedAt:new Date(x.created_at).toISOString(),recordedByUserId:x.created_by_user_id};
    });
  }
  async getSupportPerformance(scope:CrmAccessScope) {
    const result=await this.db.query<any>(`
      WITH accessible_tickets AS (
        SELECT t.* FROM crm_support_tickets t
        JOIN organisations o ON o.id=t.organisation_id AND o.status='active'
        JOIN organisation_memberships m ON m.organisation_id=t.organisation_id AND m.membership_status='active'
        JOIN platform_users u ON u.id=m.user_id AND u.is_active=true
        WHERE t.organisation_id=$1::uuid AND u.identity_subject=$2
          AND ($3::boolean=true OR t.division_id=ANY($4::text[]) OR t.assigned_to_user_id=u.id OR t.created_by_user_id=u.id)
      ), accessible_feedback AS (
        SELECT f.* FROM crm_support_feedback f
        JOIN accessible_tickets t ON t.id=f.ticket_id AND t.organisation_id=f.organisation_id
      )
      SELECT jsonb_build_object(
        'tickets',(SELECT jsonb_build_object(
          'total',COUNT(*),
          'open',COUNT(*) FILTER (WHERE status IN ('new','open','pending_customer')),
          'completed',COUNT(*) FILTER (WHERE status IN ('resolved','closed')),
          'urgent',COUNT(*) FILTER (WHERE priority IN ('urgent','high') AND status NOT IN ('resolved','closed')),
          'averageAgeDays',COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (COALESCE(updated_at,created_at)-created_at))/86400)::numeric,1),0)
        ) FROM accessible_tickets),
        'satisfaction',(SELECT jsonb_build_object(
          'responses',COUNT(*),'averageRating',ROUND(AVG(rating)::numeric,2),
          'fiveStar',COUNT(*) FILTER (WHERE rating=5),'lowRatings',COUNT(*) FILTER (WHERE rating<=2)
        ) FROM accessible_feedback),
        'categories',(SELECT COALESCE(jsonb_agg(jsonb_build_object('category',category,'tickets',tickets,'averageRating',average_rating) ORDER BY tickets DESC),'[]'::jsonb)
          FROM (SELECT t.category,COUNT(DISTINCT t.id)::int AS tickets,ROUND(AVG(f.rating)::numeric,2) AS average_rating
            FROM accessible_tickets t LEFT JOIN accessible_feedback f ON f.ticket_id=t.id
            GROUP BY t.category) category_stats),
        'monthly',(SELECT COALESCE(jsonb_agg(jsonb_build_object('month',to_char(month_start,'YYYY-MM'),'tickets',tickets,'completed',completed) ORDER BY month_start),'[]'::jsonb)
          FROM (SELECT months.month_start,COUNT(t.id)::int AS tickets,
            COUNT(t.id) FILTER (WHERE t.status IN ('resolved','closed'))::int AS completed
            FROM generate_series(date_trunc('month',now())-interval '5 months',date_trunc('month',now()),interval '1 month') months(month_start)
            LEFT JOIN accessible_tickets t ON t.created_at>=months.month_start AND t.created_at<months.month_start+interval '1 month'
            GROUP BY months.month_start) monthly_stats)
      ) AS performance`,[scope.organisationId,scope.actorSubject,scope.organisationWide,scope.divisionIds]);
    return result.rows[0]?.performance??{tickets:{total:0,open:0,completed:0,urgent:0,averageAgeDays:0},satisfaction:{responses:0,averageRating:null,fiveStar:0,lowRatings:0},categories:[],monthly:[]};
  }

}
