import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import type { ContractRepository,ContractScope } from "./contracts.js";
type Row=Record<string,any>;
const iso=(v:any)=>v==null?null:new Date(v).toISOString();
const date=(v:any)=>v==null?null:String(v).slice(0,10);
const mapContract=(r:Row)=>({id:r.id,opportunityId:r.opportunity_id,proposalId:r.proposal_id,divisionId:r.division_id,
 referenceCode:r.reference_code,counterpartyName:r.counterparty_name,title:r.title,contractType:r.contract_type,status:r.status,
 effectiveDate:date(r.effective_date),expiryDate:date(r.expiry_date),renewalNoticeDays:r.renewal_notice_days,
 currency:r.currency?.trim()??null,contractValue:r.contract_value==null?null:String(r.contract_value),documentUrl:r.document_url,
 ownerUserId:r.owner_user_id,createdAt:iso(r.created_at),updatedAt:iso(r.updated_at)});
const mapObligation=(r:Row)=>({id:r.id,contractId:r.contract_id,title:r.title,description:r.description,
 responsibleParty:r.responsible_party,dueDate:date(r.due_date),status:r.status,evidenceUrl:r.evidence_url,
 ownerUserId:r.owner_user_id,createdAt:iso(r.created_at),updatedAt:iso(r.updated_at)});
const mapMilestone=(r:Row)=>({id:r.id,contractId:r.contract_id,opportunityId:r.opportunity_id,divisionId:r.division_id,
 referenceCode:r.reference_code,title:r.title,description:r.description,dueDate:date(r.due_date),
 completedAt:iso(r.completed_at),status:r.status,ownerUserId:r.owner_user_id,createdAt:iso(r.created_at),updatedAt:iso(r.updated_at)});
async function actor(tx:ApprovalTransaction,s:ContractScope){
 const r=await tx.query<{id:string}>(`SELECT u.id FROM platform_users u JOIN organisation_memberships m ON m.user_id=u.id
 JOIN organisations o ON o.id=m.organisation_id WHERE m.organisation_id=$1::uuid AND u.identity_subject=$2
 AND u.is_active=true AND m.membership_status='active' AND o.status='active' FOR SHARE`,[s.organisationId,s.actorSubject]);
 if(!r.rows[0])throw new Error("active_organisation_membership_required");return r.rows[0].id;
}
async function event(tx:ApprovalTransaction,s:ContractScope,actorId:string,type:string,id:string,action:string,contractId:string|null,metadata:Row={}){
 await tx.query(`INSERT INTO contract_governance_events(id,organisation_id,actor_user_id,contract_id,resource_type,resource_id,action,metadata)
 VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8::jsonb)`,
 [randomUUID(),s.organisationId,actorId,contractId,type,id,action,JSON.stringify(metadata)]);
}
export class PostgresContractRepository implements ContractRepository {
 constructor(private readonly db:ApprovalDatabase,private readonly uuid:()=>string=randomUUID){}
 async listContracts(s:ContractScope){
  const r=await this.db.query<Row>(`SELECT c.* FROM commercial_contracts c JOIN organisations o ON o.id=c.organisation_id AND o.status='active'
   WHERE c.organisation_id=$1::uuid AND EXISTS(SELECT 1 FROM organisation_memberships m JOIN platform_users u ON u.id=m.user_id
   WHERE m.organisation_id=c.organisation_id AND m.membership_status='active' AND u.is_active=true AND u.identity_subject=$2)
   AND ($3::boolean OR c.division_id=ANY($4::text[])) ORDER BY c.expiry_date NULLS LAST,c.updated_at DESC LIMIT 300`,
   [s.organisationId,s.actorSubject,s.organisationWide,s.divisionIds]);return r.rows.map(mapContract);
 }
 async createContract(s:ContractScope,i:any){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);if(!s.organisationWide&&!s.divisionIds.includes(i.divisionId))throw Error("division_scope_denied");
   const links=await tx.query<{ok:boolean}>(`SELECT
    ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM partnership_opportunities o WHERE o.id=$1::uuid AND o.organisation_id=$3::uuid AND o.division_id=$2)) AND
    ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM proposals p JOIN partnership_opportunities o ON o.id=p.opportunity_id AND o.organisation_id=p.organisation_id
      WHERE p.id=$4::uuid AND p.organisation_id=$3::uuid AND o.division_id=$2
      AND ($1::uuid IS NULL OR p.opportunity_id=$1::uuid))) AS ok`,
    [i.opportunityId??null,i.divisionId,s.organisationId,i.proposalId??null]);
   if(links.rows[0]?.ok!==true)throw Error("contract_source_reference_scope_mismatch");
   const id=this.uuid();const r=await tx.query<Row>(`INSERT INTO commercial_contracts(id,organisation_id,opportunity_id,proposal_id,division_id,reference_code,counterparty_name,title,contract_type,effective_date,expiry_date,renewal_notice_days,currency,contract_value,document_url,owner_user_id)
   VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9,$10::date,$11::date,$12,$13,$14::numeric,$15,$16::uuid) RETURNING *`,
   [id,s.organisationId,i.opportunityId??null,i.proposalId??null,i.divisionId,i.referenceCode,i.counterpartyName,i.title,i.contractType,i.effectiveDate??null,i.expiryDate??null,i.renewalNoticeDays??30,i.currency??null,i.contractValue??null,i.documentUrl??null,a]);
   if(!r.rows[0])throw Error("contract_insert_failed");await event(tx,s,a,"contract",id,"contract.created",id,{referenceCode:i.referenceCode});return mapContract(r.rows[0]);});
 }
 async updateContract(s:ContractScope,id:string,i:any){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);
   const r=await tx.query<Row>(`UPDATE commercial_contracts SET status=COALESCE($3,status),
    effective_date=CASE WHEN $4::boolean THEN $5::date ELSE effective_date END,
    expiry_date=CASE WHEN $6::boolean THEN $7::date ELSE expiry_date END,
    renewal_notice_days=COALESCE($8,renewal_notice_days),
    document_url=CASE WHEN $9::boolean THEN $10 ELSE document_url END,updated_at=now()
    WHERE id=$1::uuid AND organisation_id=$2::uuid AND ($11::boolean OR division_id=ANY($12::text[]))
    AND ($3::text IS NULL OR status=$3 OR (status='draft' AND $3='under_review') OR
      (status='under_review' AND $3 IN ('draft','approved_for_signature')) OR
      (status='approved_for_signature' AND $3='executed') OR
      (status='executed' AND $3 IN ('active','completed','terminated','expired')) OR
      (status='active' AND $3 IN ('completed','terminated','expired')))
    RETURNING *`,[id,s.organisationId,i.status??null,"effectiveDate" in i,i.effectiveDate??null,
     "expiryDate" in i,i.expiryDate??null,i.renewalNoticeDays??null,"documentUrl" in i,i.documentUrl??null,s.organisationWide,s.divisionIds]);
   if(!r.rows[0])return null;await event(tx,s,a,"contract",id,"contract.updated",id,i);return mapContract(r.rows[0]);});
 }
 async listObligations(s:ContractScope,contractId:string){
  const r=await this.db.query<Row>(`SELECT ob.* FROM contract_obligations ob JOIN commercial_contracts c
   ON c.id=ob.contract_id AND c.organisation_id=ob.organisation_id
   WHERE ob.organisation_id=$1::uuid AND ob.contract_id=$2::uuid
   AND EXISTS(SELECT 1 FROM organisation_memberships m JOIN platform_users u ON u.id=m.user_id
    WHERE m.organisation_id=ob.organisation_id AND m.membership_status='active' AND u.is_active AND u.identity_subject=$3)
   AND ($4::boolean OR c.division_id=ANY($5::text[])) ORDER BY ob.due_date NULLS LAST LIMIT 300`,
   [s.organisationId,contractId,s.actorSubject,s.organisationWide,s.divisionIds]);return r.rows.map(mapObligation);
 }
 async createObligation(s:ContractScope,contractId:string,i:any){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);const id=this.uuid();
   const r=await tx.query<Row>(`INSERT INTO contract_obligations(id,organisation_id,contract_id,title,description,responsible_party,due_date,owner_user_id)
    SELECT $1::uuid,$2::uuid,c.id,$4,$5,$6,$7::date,$8::uuid FROM commercial_contracts c
    WHERE c.id=$3::uuid AND c.organisation_id=$2::uuid AND ($9::boolean OR c.division_id=ANY($10::text[])) RETURNING *`,
    [id,s.organisationId,contractId,i.title,i.description??null,i.responsibleParty,i.dueDate??null,i.ownerUserId??a,s.organisationWide,s.divisionIds]);
   if(!r.rows[0])throw Error("contract_not_found_or_forbidden");await event(tx,s,a,"obligation",id,"obligation.created",contractId);return mapObligation(r.rows[0]);});
 }
 async updateObligation(s:ContractScope,id:string,i:any){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);
   const r=await tx.query<Row>(`UPDATE contract_obligations ob SET status=COALESCE($3,ob.status),
    due_date=CASE WHEN $4::boolean THEN $5::date ELSE ob.due_date END,
    evidence_url=CASE WHEN $6::boolean THEN $7 ELSE ob.evidence_url END,
    owner_user_id=CASE WHEN $8::boolean THEN $9::uuid ELSE ob.owner_user_id END,updated_at=now()
    FROM commercial_contracts c WHERE ob.id=$1::uuid AND ob.organisation_id=$2::uuid
    AND c.id=ob.contract_id AND c.organisation_id=ob.organisation_id
    AND ($10::boolean OR c.division_id=ANY($11::text[])) RETURNING ob.*`,
    [id,s.organisationId,i.status??null,"dueDate" in i,i.dueDate??null,"evidenceUrl" in i,i.evidenceUrl??null,"ownerUserId" in i,i.ownerUserId??null,s.organisationWide,s.divisionIds]);
   if(!r.rows[0])return null;await event(tx,s,a,"obligation",id,"obligation.updated",r.rows[0].contract_id,i);return mapObligation(r.rows[0]);});
 }
 async listMilestones(s:ContractScope){
  const r=await this.db.query<Row>(`SELECT m.* FROM delivery_milestones m WHERE m.organisation_id=$1::uuid
   AND EXISTS(SELECT 1 FROM organisation_memberships om JOIN platform_users u ON u.id=om.user_id
    WHERE om.organisation_id=m.organisation_id AND om.membership_status='active' AND u.is_active AND u.identity_subject=$2)
   AND ($3::boolean OR m.division_id=ANY($4::text[])) ORDER BY m.due_date NULLS LAST LIMIT 500`,
   [s.organisationId,s.actorSubject,s.organisationWide,s.divisionIds]);return r.rows.map(mapMilestone);
 }
 async createMilestone(s:ContractScope,i:any){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);if(!s.organisationWide&&!s.divisionIds.includes(i.divisionId))throw Error("division_scope_denied");
   const id=this.uuid();const r=await tx.query<Row>(`INSERT INTO delivery_milestones(id,organisation_id,contract_id,opportunity_id,division_id,reference_code,title,description,due_date,owner_user_id)
    VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9::date,$10::uuid) RETURNING *`,
    [id,s.organisationId,i.contractId??null,i.opportunityId??null,i.divisionId,i.referenceCode,i.title,i.description??null,i.dueDate??null,i.ownerUserId??a]);
   if(!r.rows[0])throw Error("milestone_insert_failed");await event(tx,s,a,"milestone",id,"milestone.created",i.contractId??null);return mapMilestone(r.rows[0]);});
 }
 async updateMilestone(s:ContractScope,id:string,i:any){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);
   const r=await tx.query<Row>(`UPDATE delivery_milestones SET status=COALESCE($3,status),
    due_date=CASE WHEN $4::boolean THEN $5::date ELSE due_date END,
    description=CASE WHEN $6::boolean THEN $7 ELSE description END,
    owner_user_id=CASE WHEN $8::boolean THEN $9::uuid ELSE owner_user_id END,
    completed_at=CASE WHEN $3='completed' THEN COALESCE(completed_at,now()) WHEN $3 IS NOT NULL THEN NULL ELSE completed_at END,
    updated_at=now() WHERE id=$1::uuid AND organisation_id=$2::uuid
    AND ($10::boolean OR division_id=ANY($11::text[])) RETURNING *`,
    [id,s.organisationId,i.status??null,"dueDate" in i,i.dueDate??null,"description" in i,i.description??null,"ownerUserId" in i,i.ownerUserId??null,s.organisationWide,s.divisionIds]);
   if(!r.rows[0])return null;await event(tx,s,a,"milestone",id,"milestone.updated",r.rows[0].contract_id);return mapMilestone(r.rows[0]);});
 }
 async upcomingRenewals(s:ContractScope,days:number){
  const r=await this.db.query<Row>(`SELECT id,reference_code,title,counterparty_name,division_id,expiry_date,
   (expiry_date - CURRENT_DATE) AS days_until_expiry,renewal_notice_days
   FROM commercial_contracts WHERE organisation_id=$1::uuid AND status IN ('executed','active')
   AND expiry_date IS NOT NULL AND expiry_date BETWEEN CURRENT_DATE AND CURRENT_DATE + ($3::int)
   AND ($4::boolean OR division_id=ANY($5::text[]))
   AND EXISTS(SELECT 1 FROM organisation_memberships m JOIN platform_users u ON u.id=m.user_id
    WHERE m.organisation_id=commercial_contracts.organisation_id AND m.membership_status='active'
    AND u.is_active AND u.identity_subject=$2)
   ORDER BY expiry_date LIMIT 200`,[s.organisationId,s.actorSubject,days,s.organisationWide,s.divisionIds]);
  return r.rows.map(r=>({...r,expiryDate:date(r.expiry_date),daysUntilExpiry:r.days_until_expiry}));
 }
 async handoverToProject(s:ContractScope,contractId:string,input:{referenceCode:string;title:string;startDate?:string|null;targetDate?:string|null}){
  return this.db.transaction(async tx=>{const a=await actor(tx,s);
   const contract=await tx.query<Row>(`SELECT id,division_id,status FROM commercial_contracts WHERE id=$1::uuid AND organisation_id=$2::uuid
    AND status IN ('executed','active') AND ($3::boolean OR division_id=ANY($4::text[])) FOR UPDATE`,
    [contractId,s.organisationId,s.organisationWide,s.divisionIds]);
   if(!contract.rows[0])throw Error("executed_contract_not_found_or_forbidden");
   const project=await tx.query<Row>(`INSERT INTO projects(id,organisation_id,division_id,reference_code,title,status,owner_user_id,start_date,target_date,source_contract_id)
    VALUES($1::uuid,$2::uuid,$3,$4,$5,'planned',$6::uuid,$7::date,$8::date,$9::uuid)
    RETURNING id,reference_code,division_id,title,status,owner_user_id,start_date,target_date`,
    [this.uuid(),s.organisationId,contract.rows[0].division_id,input.referenceCode,input.title,a,input.startDate??null,input.targetDate??null,contractId]);
   if(!project.rows[0])throw Error("project_handover_failed");
   await event(tx,s,a,"project_handover",project.rows[0].id,"contract.project_handover",contractId,{referenceCode:input.referenceCode});
   return project.rows[0];
  });
 }
}
