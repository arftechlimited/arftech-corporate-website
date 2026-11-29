import { randomUUID } from "node:crypto";
import type { SqlResult } from "../dashboard/postgres-overview-provider.js";
import type { PartnershipRepository, PartnershipScope } from "./contracts.js";

interface Db { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<SqlResult<Row>> }
type Row = Record<string, any>;
const APPROVAL_ROLES = ["super_admin", "executive", "division_lead", "project_manager"];
const iso = (v: Date | string | null) => v == null ? null : new Date(v).toISOString();
function partner(r: Row) {
  return { id:r.id, name:r.name, partnerType:r.partner_type, status:r.status, website:r.website,
    contactName:r.contact_name, contactEmail:r.contact_email, contactPhone:r.contact_phone,
    ownerUserId:r.owner_user_id, notes:r.notes, createdAt:iso(r.created_at), updatedAt:iso(r.updated_at) };
}
function opportunity(r: Row) {
  return { id:r.id, partnerId:r.partner_id, divisionId:r.division_id, referenceCode:r.reference_code,
    title:r.title, description:r.description, stage:r.stage,
    estimatedValue:r.estimated_value == null ? null : String(r.estimated_value), currency:r.currency?.trim() ?? null,
    ownerUserId:r.owner_user_id, nextActionAt:iso(r.next_action_at), createdAt:iso(r.created_at), updatedAt:iso(r.updated_at) };
}
function proposal(r: Row) {
  return { id:r.id, opportunityId:r.opportunity_id, referenceCode:r.reference_code, title:r.title,
    version:r.version, status:r.status, summary:r.summary, documentUrl:r.document_url,
    submittedAt:iso(r.submitted_at), createdByUserId:r.created_by_user_id,
    createdAt:iso(r.created_at), updatedAt:iso(r.updated_at) };
}
export class PostgresPartnershipRepository implements PartnershipRepository {
  constructor(private readonly db: Db, private readonly uuid: () => string = randomUUID) {}
  private async actor(scope: PartnershipScope) {
    const r = await this.db.query<{id:string}>(
      `SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
       JOIN organisations o ON o.id=m.organisation_id
       WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2 AND u.is_active=true
       AND m.membership_status='active' AND o.status='active' LIMIT 1`,
      [scope.organisationId, scope.actorSubject]);
    if (!r.rows[0]) throw new Error("active_organisation_membership_required");
    return r.rows[0].id;
  }
  private divisionSql(scope: PartnershipScope, start: number) {
    return scope.organisationWide ? { sql:"", values:[] as unknown[] } :
      { sql:` AND division_id = ANY($${start}::text[])`, values:[scope.divisionIds] };
  }
  async listPartners(scope: PartnershipScope, filters: {status?: string}) {
    await this.actor(scope);
    const r=await this.db.query<Row>(
      `SELECT p.* FROM partners p WHERE p.organisation_id=$1::uuid
       AND ($2::text IS NULL OR p.status=$2)
       AND ($3::boolean OR EXISTS (SELECT 1 FROM partnership_opportunities o
         WHERE o.partner_id=p.id AND o.organisation_id=p.organisation_id
         AND o.division_id=ANY($4::text[])))
       ORDER BY p.name LIMIT 300`,
      [scope.organisationId,filters.status??null,scope.organisationWide,scope.divisionIds]);
    return r.rows.map(partner);
  }
  async createPartner(scope: PartnershipScope, input: any) {
    const actor=await this.actor(scope), id=this.uuid();
    const r=await this.db.query<Row>(
      `INSERT INTO partners(id,organisation_id,name,partner_type,website,contact_name,contact_email,contact_phone,owner_user_id,notes)
       VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,COALESCE($9::uuid,$10::uuid),$11) RETURNING *`,
      [id,scope.organisationId,input.name,input.partnerType,input.website??null,input.contactName??null,
       input.contactEmail??null,input.contactPhone??null,input.ownerUserId??actor,input.notes??null]);
    if(!r.rows[0]) throw new Error("partner_insert_failed"); return partner(r.rows[0]);
  }
  async updatePartner(scope: PartnershipScope,id:string,input:any) {
    await this.actor(scope);
    const r=await this.db.query<Row>(
      `UPDATE partners SET
       name=COALESCE($3,name), partner_type=COALESCE($4,partner_type), status=COALESCE($5,status),
       website=CASE WHEN $6::boolean THEN $7 ELSE website END,
       contact_name=CASE WHEN $8::boolean THEN $9 ELSE contact_name END,
       contact_email=CASE WHEN $10::boolean THEN $11 ELSE contact_email END,
       contact_phone=CASE WHEN $12::boolean THEN $13 ELSE contact_phone END,
       owner_user_id=CASE WHEN $14::boolean THEN $15::uuid ELSE owner_user_id END,
       notes=CASE WHEN $16::boolean THEN $17 ELSE notes END, updated_at=now()
       WHERE organisation_id=$1::uuid AND id=$2::uuid
       AND ($18::boolean OR EXISTS (SELECT 1 FROM partnership_opportunities o
         WHERE o.partner_id=partners.id AND o.organisation_id=partners.organisation_id
         AND o.division_id=ANY($19::text[]))) RETURNING *`,
      [scope.organisationId,id,input.name??null,input.partnerType??null,input.status??null,
       "website" in input,input.website??null,"contactName" in input,input.contactName??null,
       "contactEmail" in input,input.contactEmail??null,"contactPhone" in input,input.contactPhone??null,
       "ownerUserId" in input,input.ownerUserId??null,"notes" in input,input.notes??null,
       scope.organisationWide,scope.divisionIds]);
    return r.rows[0]?partner(r.rows[0]):null;
  }
  async listOpportunities(scope: PartnershipScope, filters:{divisionId?:string;stage?:string}) {
    await this.actor(scope);
    const divisions=scope.organisationWide ? null : scope.divisionIds;
    const r=await this.db.query<Row>(
      `SELECT * FROM partnership_opportunities WHERE organisation_id=$1::uuid
       AND ($2::text IS NULL OR division_id=$2)
       AND ($3::text[] IS NULL OR division_id=ANY($3::text[]))
       AND ($4::text IS NULL OR stage=$4) ORDER BY updated_at DESC LIMIT 300`,
      [scope.organisationId,filters.divisionId??null,divisions,filters.stage??null]);
    return r.rows.map(opportunity);
  }
  async createOpportunity(scope: PartnershipScope,input:any) {
    const actor=await this.actor(scope);
    if(!scope.organisationWide&&!scope.divisionIds.includes(input.divisionId)) throw new Error("division_scope_denied");
    const r=await this.db.query<Row>(
      `INSERT INTO partnership_opportunities(id,organisation_id,partner_id,division_id,reference_code,title,description,estimated_value,currency,owner_user_id,next_action_at)
       VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::numeric,$9,COALESCE($10::uuid,$11::uuid),$12::timestamptz) RETURNING *`,
      [this.uuid(),scope.organisationId,input.partnerId??null,input.divisionId,input.referenceCode,input.title,
       input.description??null,input.estimatedValue??null,input.currency??null,input.ownerUserId??actor,input.nextActionAt??null]);
    if(!r.rows[0]) throw new Error("opportunity_insert_failed"); return opportunity(r.rows[0]);
  }
  async updateOpportunity(scope: PartnershipScope,id:string,input:any) {
    await this.actor(scope);
    const r=await this.db.query<Row>(
      `UPDATE partnership_opportunities SET
       partner_id=CASE WHEN $3::boolean THEN $4::uuid ELSE partner_id END,
       title=COALESCE($5,title), description=CASE WHEN $6::boolean THEN $7 ELSE description END,
       stage=COALESCE($8,stage), estimated_value=CASE WHEN $9::boolean THEN $10::numeric ELSE estimated_value END,
       currency=CASE WHEN $11::boolean THEN $12 ELSE currency END,
       owner_user_id=CASE WHEN $13::boolean THEN $14::uuid ELSE owner_user_id END,
       next_action_at=CASE WHEN $15::boolean THEN $16::timestamptz ELSE next_action_at END, updated_at=now()
       WHERE organisation_id=$1::uuid AND id=$2::uuid AND ($17::boolean OR division_id=ANY($18::text[]))
       RETURNING *`,
      [scope.organisationId,id,"partnerId" in input,input.partnerId??null,input.title??null,
       "description" in input,input.description??null,input.stage??null,"estimatedValue" in input,input.estimatedValue??null,
       "currency" in input,input.currency??null,"ownerUserId" in input,input.ownerUserId??null,
       "nextActionAt" in input,input.nextActionAt??null,scope.organisationWide,scope.divisionIds]);
    return r.rows[0]?opportunity(r.rows[0]):null;
  }
  async listProposals(scope:PartnershipScope,opportunityId?:string) {
    await this.actor(scope);
    const r=await this.db.query<Row>(
      `SELECT p.* FROM proposals p JOIN partnership_opportunities o
       ON o.id=p.opportunity_id AND o.organisation_id=p.organisation_id
       WHERE p.organisation_id=$1::uuid AND ($2::uuid IS NULL OR p.opportunity_id=$2::uuid)
       AND ($3::boolean OR o.division_id=ANY($4::text[]))
       ORDER BY p.created_at DESC LIMIT 300`,
      [scope.organisationId,opportunityId??null,scope.organisationWide,scope.divisionIds]);
    return r.rows.map(proposal);
  }
  async createProposal(scope:PartnershipScope,input:any) {
    const actor=await this.actor(scope);
    const allowed=await this.db.query<{id:string}>(
      `SELECT id FROM partnership_opportunities WHERE id=$1::uuid AND organisation_id=$2::uuid
       AND ($3::boolean OR division_id=ANY($4::text[]))`,
      [input.opportunityId,scope.organisationId,scope.organisationWide,scope.divisionIds]);
    if(!allowed.rows[0]) throw new Error("opportunity_not_found_or_forbidden");
    const r=await this.db.query<Row>(
      `INSERT INTO proposals(id,organisation_id,opportunity_id,reference_code,title,summary,document_url,created_by_user_id)
       VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::uuid) RETURNING *`,
      [this.uuid(),scope.organisationId,input.opportunityId,input.referenceCode,input.title,
       input.summary??null,input.documentUrl??null,actor]);
    if(!r.rows[0]) throw new Error("proposal_insert_failed"); return proposal(r.rows[0]);
  }
  async updateProposal(scope:PartnershipScope,id:string,input:any) {
    await this.actor(scope);
    const r=await this.db.query<Row>(
      `UPDATE proposals p SET title=COALESCE($3,p.title),
       summary=CASE WHEN $4::boolean THEN $5 ELSE p.summary END,
       document_url=CASE WHEN $6::boolean THEN $7 ELSE p.document_url END,
       status=COALESCE($8,p.status),
       submitted_at=CASE WHEN $8='submitted' THEN COALESCE(p.submitted_at,now()) ELSE p.submitted_at END,
       updated_at=now()
       FROM partnership_opportunities o
       WHERE p.id=$2::uuid AND p.organisation_id=$1::uuid
       AND o.id=p.opportunity_id AND o.organisation_id=p.organisation_id
       AND ($9::boolean OR o.division_id=ANY($10::text[]))
       AND (p.status NOT IN ('accepted','rejected','withdrawn') OR $8 IS NULL)
       RETURNING p.*`,
      [scope.organisationId,id,input.title??null,"summary" in input,input.summary??null,
       "documentUrl" in input,input.documentUrl??null,input.status??null,scope.organisationWide,scope.divisionIds]);
    return r.rows[0]?proposal(r.rows[0]):null;
  }
}
