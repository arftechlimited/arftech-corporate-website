import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";
import { ResendProviderError } from "./invitation-email.js";
import type { PlatformRole } from "../security/principal.js";

interface Tx { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }
interface Db { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>; transaction<T>(work:(tx:Tx)=>Promise<T>):Promise<T> }
const Role=z.object({role:z.enum(["executive","division_lead","project_manager","finance","staff","client_partner"]),divisionId:z.string().min(1).max(120).optional()}).superRefine((v,c)=>{if(v.role==="division_lead"&&!v.divisionId)c.addIssue({code:"custom",message:"division_lead_requires_division"});if(v.role!=="division_lead"&&v.divisionId)c.addIssue({code:"custom",message:"division_scope_only_for_division_lead"});});
const Roles=z.array(Role).min(1).max(20).superRefine((v,c)=>{const keys=v.map(x=>x.role+":"+(x.divisionId??""));if(new Set(keys).size!==keys.length)c.addIssue({code:"custom",message:"duplicate_roles"});});
const InviteInput=z.object({email:z.string().trim().email().max(320),roles:Roles,expiresInHours:z.number().int().min(1).max(168).default(72)}).strict();
const Uuid=z.string().uuid();
async function actor(tx:Tx,org:string,subject:string,provider:string){const r=await tx.query<{id:string}>("SELECT pu.id::text AS id FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id WHERE pu.identity_provider=$2 AND pu.identity_subject=$3 AND om.organisation_id=$1 AND om.membership_status='active' LIMIT 1",[org,provider,subject]);if(!r.rows[0])throw new Error("admin_actor_not_found");return r.rows[0].id;}
async function audit(tx:Tx,actorId:string,org:string,action:string,id:string,metadata:unknown){await tx.query("INSERT INTO audit_events(id,actor_user_id,organisation_id,action,resource_type,resource_id,outcome,metadata) VALUES($1,$2,$3,$4,'organisation_invitation',$5,'success',$6::jsonb)",[randomUUID(),actorId,org,action,id,JSON.stringify(metadata)]);}
export interface InvitationAcceptanceService { acceptByTokenHash(tokenHash:string, identitySubject:string, email:string, displayName:string):Promise<{id:string;email:string;roles:unknown[]}|null> }
export interface InvitationDeliveryRecorder { recordEmailDelivery(organisationId:string, invitationId:string, status:"sent"|"failed", providerMessageId?:string):Promise<void> }
export class PostgresInvitationRepository implements InvitationAcceptanceService,InvitationDeliveryRecorder{
 constructor(private readonly db:Db,private readonly provider:string){if(!provider||provider.trim()!==provider||provider.length>160)throw new Error("invalid_identity_provider");}
 async list(org:string){const r=await this.db.query("SELECT i.id::text AS id,i.email,i.role_assignments AS roles,i.expires_at,i.created_at,i.accepted_at,i.revoked_at,i.email_delivery_status,i.email_sent_at,inviter.display_name AS invited_by,accepted.display_name AS accepted_by,CASE WHEN i.accepted_at IS NOT NULL THEN 'accepted' WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.expires_at<=now() THEN 'expired' ELSE 'pending' END AS status FROM organisation_invitations i JOIN platform_users inviter ON inviter.id=i.invited_by_user_id LEFT JOIN platform_users accepted ON accepted.id=i.accepted_user_id WHERE i.organisation_id=$1 ORDER BY i.created_at DESC LIMIT 250",[org]);return r.rows;}
 async create(org:string,subject:string,input:z.infer<typeof InviteInput>){return this.db.transaction(async tx=>{const by=await actor(tx,org,subject,this.provider);const divisions=[...new Set(input.roles.flatMap(x=>x.divisionId?[x.divisionId]:[]))];if(divisions.length){const d=await tx.query<{id:string}>("SELECT id FROM divisions WHERE is_active=true AND id=ANY($1::text[])",[divisions]);if(d.rows.length!==divisions.length)throw new Error("invalid_or_inactive_division");}
 const email=input.email.toLowerCase();await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[org+":"+email+":"+this.provider]);
 const existing=await tx.query("SELECT id FROM organisation_invitations WHERE organisation_id=$1 AND email=$2 AND identity_provider=$3 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",[org,email,this.provider]);if(existing.rows.length)throw new Error("invitation_already_pending");
 const id=randomUUID();const invitationToken=randomBytes(32).toString("base64url");const tokenHash=createHash("sha256").update(invitationToken,"utf8").digest("hex");const created=await tx.query<{id:string;expires_at:string}>("INSERT INTO organisation_invitations(id,organisation_id,email,identity_provider,role_assignments,invited_by_user_id,expires_at,invitation_token_hash) VALUES($1,$2,$3,$4,$5::jsonb,$6,now()+($7::text||' hours')::interval,$8) RETURNING id::text AS id,expires_at",[id,org,email,this.provider,JSON.stringify(input.roles),by,input.expiresInHours,tokenHash]);await audit(tx,by,org,"user_invitation.created",id,{email,roles:input.roles,expiresInHours:input.expiresInHours});return {...created.rows[0],invitationToken};});}

 async acceptByTokenHash(tokenHash:string,identitySubject:string,email:string,displayName:string){
  if(!/^[0-9a-f]{64}$/.test(tokenHash)||!identitySubject||identitySubject.length>255||identitySubject.trim()!==identitySubject||!email||email.length>320||!displayName||displayName.length>160)return null;
  return this.db.transaction(async tx=>{
   const found=await tx.query<{id:string;organisation_id:string;email:string;role_assignments:{role:PlatformRole;divisionId?:string}[]}>("SELECT id::text AS id,organisation_id::text AS organisation_id,email,role_assignments FROM organisation_invitations WHERE invitation_token_hash=$1 AND identity_provider=$2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",[tokenHash,this.provider]);
   const invite=found.rows[0];if(!invite||invite.email!==email.toLowerCase())return null;
   const roles=invite.role_assignments;
   if(!Array.isArray(roles)||roles.length===0||roles.some(x=>!x||!["executive","division_lead","project_manager","finance","staff","client_partner"].includes(x.role)||((x.role==="division_lead")!==Boolean(x.divisionId))))throw new Error("invalid_invitation_roles");
   const divisions=[...new Set(roles.flatMap(x=>x.divisionId?[x.divisionId]:[]))];
   if(divisions.length){const d=await tx.query<{id:string}>("SELECT id FROM divisions WHERE is_active=true AND id=ANY($1::text[])",[divisions]);if(d.rows.length!==divisions.length)throw new Error("invalid_or_inactive_division");}
   const userId=randomUUID();
   await tx.query("INSERT INTO platform_users(id,identity_provider,identity_subject,display_name,email,is_active) VALUES($1,$2,$3,$4,$5,true)",[userId,this.provider,identitySubject,displayName.trim(),invite.email]);
   await tx.query("INSERT INTO organisation_memberships(organisation_id,user_id,membership_status,joined_at) VALUES($1,$2,'active',now())",[invite.organisation_id,userId]);
   for(const role of roles)await tx.query("INSERT INTO user_roles(id,user_id,role,division_id) VALUES($1,$2,$3,$4)",[randomUUID(),userId,role.role,role.divisionId??null]);
   await tx.query("UPDATE organisation_invitations SET accepted_at=now(),accepted_user_id=$2,invitation_token_hash=NULL WHERE id=$1",[invite.id,userId]);
   await audit(tx,userId,invite.organisation_id,"user_invitation.accepted",invite.id,{email:invite.email,identitySubject,roles});
   return {id:userId,email:invite.email,roles};
  });
 }

 async recordEmailDelivery(organisationId:string,invitationId:string,status:"sent"|"failed",providerMessageId?:string){
  if(status==="sent"&&(!providerMessageId||providerMessageId.length>256))throw new Error("invalid_email_provider_message_id");
  await this.db.transaction(async tx=>{
   const found=await tx.query<{invited_by_user_id:string}>("SELECT invited_by_user_id::text AS invited_by_user_id FROM organisation_invitations WHERE id=$1 AND organisation_id=$2 FOR UPDATE",[invitationId,organisationId]);
   const invitation=found.rows[0];if(!invitation)throw new Error("invitation_not_found");
   await tx.query("UPDATE organisation_invitations SET email_delivery_status=$3,email_provider_message_id=$4,email_sent_at=CASE WHEN $3='sent' THEN now() ELSE NULL END WHERE id=$1 AND organisation_id=$2",[invitationId,organisationId,status,status==="sent"?providerMessageId:null]);
   await audit(tx,invitation.invited_by_user_id,organisationId,status==="sent"?"user_invitation.email_sent":"user_invitation.email_failed",invitationId,{provider:"resend"});
  });
 }
 async revoke(org:string,subject:string,id:string){return this.db.transaction(async tx=>{const by=await actor(tx,org,subject,this.provider);const r=await tx.query<{id:string}>("UPDATE organisation_invitations SET revoked_at=now(),revoked_by_user_id=$3 WHERE id=$1 AND organisation_id=$2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() RETURNING id::text AS id",[id,org,by]);if(!r.rows.length)return false;await audit(tx,by,org,"user_invitation.revoked",id,{});return true;});}

}
export function createInvitationAdministrationRouter(repository:PostgresInvitationRepository,emailSender?:import("./invitation-email.js").InvitationEmailSender,acceptanceBaseUrl?:string){const router=Router(),admin=requireAnyRole("super_admin");router.get("/invitations",admin,async(req:Request,res:Response)=>{try{res.json({invitations:await repository.list(req.principal!.organisationId!)});}catch{res.status(503).json({error:"invitation_directory_unavailable"});}});router.post("/email-test",admin,async(req:Request,res:Response)=>{
 const parsed=z.object({email:z.string().trim().email().max(320)}).strict().safeParse(req.body);
 if(!parsed.success){res.status(400).json({error:"invalid_test_email_recipient"});return;}
 if(!emailSender?.sendTestEmail){res.status(503).json({error:"email_delivery_not_configured"});return;}
 try{await emailSender.sendTestEmail(parsed.data.email.toLowerCase());res.status(200).json({status:"sent"});}
 catch(error){
  if(error instanceof ResendProviderError){
   console.error("arftech_email_test_provider_rejected",{providerStatus:error.providerStatus,providerCode:error.providerCode});
   res.status(502).json({error:"test_email_delivery_failed",provider:{status:error.providerStatus,code:error.providerCode}});return;
  }
  const errorName=error instanceof Error?error.name:"UnknownError";
  const rawCode=error&&typeof error==="object"?(error as {code?:unknown}).code:undefined;
  const errorCode=typeof rawCode==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(rawCode)?rawCode:undefined;
  const errorMessage=error instanceof Error?error.message
    .replace(/postgres(?:ql)?:\\/\\/[^\\s]+/gi,"[redacted-connection-string]")
    .replace(/(password|passwd|secret|token|authorization|api[_-]?key)\\s*[:=]\\s*[^\\s,;]+/gi,"$1=[redacted]")
    .replace(/https?:\\/\\/[^\\s]+/gi,"[redacted-url]")
    .slice(0,180):"Unknown error";
  console.error("arftech_email_test_failed",{errorName,errorCode,message:errorMessage});
  res.status(502).json({error:"test_email_delivery_failed",diagnostic:{
    name:errorName.slice(0,80),
    ...(errorCode?{code:errorCode}:{}),
    message:errorMessage,
  }});
 }
});
router.post("/invitations",admin,async(req:Request,res:Response)=>{const p=InviteInput.safeParse(req.body);if(!p.success){res.status(400).json({error:"invalid_invitation_input"});return;}try{
 const invitation=await repository.create(req.principal!.organisationId!,req.principal!.subject,p.data);
 let responseInvitation:Record<string,unknown>={...invitation},delivery:"sent"|"manual"|"manual_fallback"="manual";
 if(emailSender&&acceptanceBaseUrl){
  const acceptanceUrl=new URL(acceptanceBaseUrl);acceptanceUrl.hash=new URLSearchParams({invite:String(invitation.invitationToken)}).toString();
  try{const sent=await emailSender.send({invitationId:String(invitation.id),recipient:p.data.email,acceptanceUrl:acceptanceUrl.toString(),expiresAt:String(invitation.expires_at),roles:p.data.roles});await repository.recordEmailDelivery(req.principal!.organisationId!,String(invitation.id),"sent",sent.providerMessageId);const {invitationToken: _oneTimeToken,...safeInvitation}=invitation;responseInvitation=safeInvitation;delivery="sent";}
  catch{await repository.recordEmailDelivery(req.principal!.organisationId!,String(invitation.id),"failed").catch(()=>undefined);delivery="manual_fallback";}
 }
 res.status(201).json({invitation:responseInvitation,delivery,notice:delivery==="sent"?"Invitation email accepted by the email provider.": "Copy the one-time acceptance link and deliver it through an approved channel."});
}catch(e){const m=e instanceof Error?e.message:"";if(m==="invalid_or_inactive_division")res.status(400).json({error:m});else if(m==="invitation_already_pending")res.status(409).json({error:m});else res.status(503).json({error:"invitation_creation_unavailable"});}});router.delete("/invitations/:invitationId",admin,async(req:Request,res:Response)=>{const id=Uuid.safeParse(req.params.invitationId);if(!id.success){res.status(400).json({error:"invalid_invitation_id"});return;}try{const revoked=await repository.revoke(req.principal!.organisationId!,req.principal!.subject,id.data);res.json({revoked});}catch{res.status(503).json({error:"invitation_revocation_unavailable"});}});return router;}
