import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";
import type { PlatformRole } from "../security/principal.js";
import type { PostgresWebSessionStore } from "../security/postgres-session-store.js";

interface Tx { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }> }
interface AdminDb { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>; transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> }
const RoleSchema = z.object({ role: z.enum(["super_admin","executive","division_lead","project_manager","finance","staff","client_partner","pricing_editor","pricing_approver"]), divisionId: z.string().min(1).max(120).optional() }).superRefine((v,c) => { if (v.role === "division_lead" && !v.divisionId) c.addIssue({code:"custom",message:"division_lead_requires_division"}); if (v.role !== "division_lead" && v.divisionId) c.addIssue({code:"custom",message:"division_scope_only_for_division_lead"}); });
const RolesSchema = z.array(RoleSchema).min(1).max(20).superRefine((v,c) => { const keys=v.map(x=>x.role+":"+(x.divisionId??"")); if(new Set(keys).size!==keys.length)c.addIssue({code:"custom",message:"duplicate_roles"}); });
const CreateSchema = z.object({identitySubject:z.string().trim().min(1).max(255),email:z.string().trim().email().max(320),displayName:z.string().trim().min(1).max(160),roles:RolesSchema}).strict();
const ActiveSchema = z.object({isActive:z.boolean()}).strict();
const ReplaceRolesSchema = z.object({roles:RolesSchema}).strict();

async function actorId(tx:Tx, org:string, subject:string, provider:string):Promise<string> {
 const r=await tx.query<{id:string}>("SELECT pu.id::text AS id FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id WHERE pu.identity_provider=$2 AND pu.identity_subject=$3 AND om.organisation_id=$1 AND om.membership_status='active' LIMIT 1",[org,provider,subject]);
 if(!r.rows[0]) throw new Error("admin_actor_not_found"); return r.rows[0].id;
}
async function audit(tx:Tx, actor:string, org:string, action:string, target:string, metadata:unknown):Promise<void> {
 await tx.query("INSERT INTO audit_events (id,actor_user_id,organisation_id,action,resource_type,resource_id,outcome,metadata) VALUES ($1,$2,$3,$4,'platform_user',$5,'success',$6::jsonb)",[randomUUID(),actor,org,action,target,JSON.stringify(metadata)]);
}

export class PostgresUserAdministrationRepository {
 constructor(private readonly db:AdminDb, private readonly identityProvider:string) { if(!identityProvider || identityProvider.length>160 || identityProvider.trim()!==identityProvider) throw new Error("invalid_user_admin_identity_provider"); }
 async list(org:string) {
  const r=await this.db.query("SELECT pu.id::text AS id,pu.identity_subject,pu.email,pu.display_name,pu.is_active,om.membership_status,COALESCE(jsonb_agg(DISTINCT jsonb_build_object('role',ur.role,'divisionId',ur.division_id)) FILTER (WHERE ur.id IS NOT NULL),'[]'::jsonb) AS roles FROM organisation_memberships om JOIN platform_users pu ON pu.id=om.user_id LEFT JOIN user_roles ur ON ur.user_id=pu.id WHERE om.organisation_id=$1 GROUP BY pu.id,om.membership_status ORDER BY pu.display_name,pu.email LIMIT 500",[org]);
  return r.rows;
 }
 async create(org:string, actorSubject:string, input:z.infer<typeof CreateSchema>) {
  return this.db.transaction(async tx=>{
   const actor=await actorId(tx,org,actorSubject,this.identityProvider);
   const divisions=[...new Set(input.roles.flatMap(x=>x.divisionId?[x.divisionId]:[]))];
   if(divisions.length){const d=await tx.query<{id:string}>("SELECT id FROM divisions WHERE is_active=true AND id=ANY($1::text[])",[divisions]);if(d.rows.length!==divisions.length)throw new Error("invalid_or_inactive_division");}
   const id=randomUUID();
   await tx.query("INSERT INTO platform_users (id,identity_provider,identity_subject,display_name,email,is_active) VALUES ($1,$2,$3,$4,$5,true)",[id,this.identityProvider,input.identitySubject,input.displayName,input.email.toLowerCase()]);
   await tx.query("INSERT INTO organisation_memberships (organisation_id,user_id,membership_status,joined_at) VALUES ($1,$2,'active',now())",[org,id]);
   for(const role of input.roles) await tx.query("INSERT INTO user_roles (id,user_id,role,division_id) VALUES ($1,$2,$3,$4)",[randomUUID(),id,role.role,role.divisionId??null]);
   await audit(tx,actor,org,"platform_user.created",id,{email:input.email.toLowerCase(),roles:input.roles}); return {id};
  });
 }
 async setActive(org:string, actorSubject:string, userId:string, active:boolean) {
  return this.db.transaction(async tx=>{
   const actor=await actorId(tx,org,actorSubject,this.identityProvider);
   const target=await tx.query<{id:string;identity_provider:string;identity_subject:string;membership_status:string}>("SELECT pu.id::text AS id,pu.identity_provider,pu.identity_subject,om.membership_status FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id WHERE pu.id=$1 AND om.organisation_id=$2 FOR UPDATE OF pu,om",[userId,org]);
   const row=target.rows[0]; if(!row)return null; if(row.id===actor && !active)throw new Error("cannot_suspend_own_account");
   if((row.membership_status==="active")===active)return {identityProvider:row.identity_provider,identitySubject:row.identity_subject};
   if(!active){
    const hasAdmin= (await tx.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role='super_admin' AND division_id IS NULL",[userId])).rows.length>0;
    if(hasAdmin){const count=await tx.query<{count:string}>("SELECT count(DISTINCT pu.id)::text AS count FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id AND om.organisation_id=$1 AND om.membership_status='active' JOIN user_roles ur ON ur.user_id=pu.id AND ur.role='super_admin' AND ur.division_id IS NULL WHERE pu.is_active=true",[org]);if(Number(count.rows[0]?.count??0)<=1)throw new Error("cannot_suspend_last_super_admin");}
   }
   await tx.query("UPDATE organisation_memberships SET membership_status=$3 WHERE organisation_id=$1 AND user_id=$2",[org,userId,active?"active":"suspended"]);
   await audit(tx,actor,org,active?"platform_user.activated":"platform_user.suspended",userId,{}); return {identityProvider:row.identity_provider,identitySubject:row.identity_subject};
  });
 }
 async replaceRoles(org:string, actorSubject:string, userId:string, roles:z.infer<typeof RolesSchema>) {
  return this.db.transaction(async tx=>{
   const actor=await actorId(tx,org,actorSubject,this.identityProvider);
   const target=await tx.query<{id:string;identity_provider:string;identity_subject:string}>("SELECT pu.id::text AS id,pu.identity_provider,pu.identity_subject FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id WHERE pu.id=$1 AND om.organisation_id=$2 FOR UPDATE OF pu,om",[userId,org]);
   const row=target.rows[0]; if(!row)return null;
   const old=await tx.query<{role:string;division_id:string|null}>("SELECT role,division_id FROM user_roles WHERE user_id=$1",[userId]);
   const wasAdmin=old.rows.some(x=>x.role==="super_admin"&&!x.division_id), staysAdmin=roles.some(x=>x.role==="super_admin"&&!x.divisionId);
   if(wasAdmin&&!staysAdmin){const count=await tx.query<{count:string}>("SELECT count(DISTINCT pu.id)::text AS count FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id AND om.organisation_id=$1 AND om.membership_status='active' JOIN user_roles ur ON ur.user_id=pu.id AND ur.role='super_admin' AND ur.division_id IS NULL WHERE pu.is_active=true",[org]);if(Number(count.rows[0]?.count??0)<=1)throw new Error("cannot_remove_last_super_admin");}
   const divisions=[...new Set(roles.flatMap(x=>x.divisionId?[x.divisionId]:[]))];
   if(divisions.length){const d=await tx.query<{id:string}>("SELECT id FROM divisions WHERE is_active=true AND id=ANY($1::text[])",[divisions]);if(d.rows.length!==divisions.length)throw new Error("invalid_or_inactive_division");}
   await tx.query("DELETE FROM user_roles WHERE user_id=$1",[userId]);
   for(const role of roles) await tx.query("INSERT INTO user_roles (id,user_id,role,division_id) VALUES ($1,$2,$3,$4)",[randomUUID(),userId,role.role,role.divisionId??null]);
   await audit(tx,actor,org,"platform_user.roles_replaced",userId,{roles}); return {identityProvider:row.identity_provider,identitySubject:row.identity_subject};
  });
 }

 async listSessions(org:string,userId:string) {
  const r=await this.db.query("SELECT ws.session_id::text AS session_id,ws.created_at,ws.last_seen_at,ws.expires_at,ws.revoked_at,ws.revoke_reason FROM web_sessions ws JOIN platform_users pu ON pu.identity_provider=ws.identity_provider AND pu.identity_subject=ws.identity_subject JOIN organisation_memberships om ON om.user_id=pu.id WHERE pu.id=$1 AND om.organisation_id=$2 ORDER BY ws.created_at DESC LIMIT 100",[userId,org]);
  return r.rows;
 }
 async revokeSession(org:string,actorSubject:string,userId:string,sessionId:string,provider:string) {
  return this.db.transaction(async tx=>{
   const actor=await actorId(tx,org,actorSubject,provider);
   const target=await tx.query<{identity_provider:string;identity_subject:string}>("SELECT pu.identity_provider,pu.identity_subject FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id WHERE pu.id=$1 AND om.organisation_id=$2",[userId,org]);
   const identity=target.rows[0];if(!identity)return false;
   const revoked=await tx.query<{session_id:string}>("UPDATE web_sessions SET revoked_at=now(),revoke_reason='administrator_revocation' WHERE session_id=$1::uuid AND identity_provider=$2 AND identity_subject=$3 AND revoked_at IS NULL RETURNING session_id",[sessionId,identity.identity_provider,identity.identity_subject]);
   if(!revoked.rows.length)return false;
   await audit(tx,actor,org,"web_session.revoked",userId,{sessionId});
   return true;
  });
 }

}

export function createUserAdministrationRouter(options:{repository:PostgresUserAdministrationRepository;sessionStore:Pick<PostgresWebSessionStore,"revokeAllForIdentity">;identityProvider:string}) {
 const router=Router(); const admin=requireAnyRole("super_admin");
 router.get("/users",admin,async(req:Request,res:Response)=>{try{res.json({users:await options.repository.list(req.principal!.organisationId!)});}catch{res.status(503).json({error:"user_directory_temporarily_unavailable"});}});
 router.post("/users",admin,async(req:Request,res:Response)=>{const p=CreateSchema.safeParse(req.body);if(!p.success){res.status(400).json({error:"invalid_user_provisioning_input"});return;}try{res.status(201).json({user:await options.repository.create(req.principal!.organisationId!,req.principal!.subject,p.data)});}catch(e){const m=e instanceof Error?e.message:"";if(m==="invalid_or_inactive_division")res.status(400).json({error:m});else if(m.includes("duplicate key"))res.status(409).json({error:"identity_already_provisioned"});else res.status(503).json({error:"user_provisioning_temporarily_unavailable"});}});
 router.get("/users/:userId/sessions",admin,async(req:Request,res:Response)=>{const id=typeof req.params.userId==="string"?req.params.userId:"";if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)){res.status(400).json({error:"invalid_user_id"});return;}try{res.json({sessions:await options.repository.listSessions(req.principal!.organisationId!,id)});}catch{res.status(503).json({error:"session_directory_temporarily_unavailable"});}});
 router.delete("/users/:userId/sessions/:sessionId",admin,async(req:Request,res:Response)=>{const id=typeof req.params.userId==="string"?req.params.userId:"",sessionId=typeof req.params.sessionId==="string"?req.params.sessionId:"";if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)){res.status(400).json({error:"invalid_session_revocation_input"});return;}try{const revoked=await options.repository.revokeSession(req.principal!.organisationId!,req.principal!.subject,id,sessionId,options.identityProvider);res.json({revoked});}catch{res.status(503).json({error:"session_revocation_temporarily_unavailable"});}});
 router.patch("/users/:userId/status",admin,async(req:Request,res:Response)=>{const p=ActiveSchema.safeParse(req.body),id=typeof req.params.userId==="string"?req.params.userId:"";if(!p.success||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)){res.status(400).json({error:"invalid_user_status_input"});return;}try{const target=await options.repository.setActive(req.principal!.organisationId!,req.principal!.subject,id,p.data.isActive);if(!target){res.status(404).json({error:"platform_user_not_found"});return;}if(!p.data.isActive)await options.sessionStore.revokeAllForIdentity(target.identityProvider,target.identitySubject,"administrator_suspension");res.json({status:p.data.isActive?"active":"suspended"});}catch(e){const m=e instanceof Error?e.message:"";if(m==="cannot_suspend_own_account"||m==="cannot_suspend_last_super_admin")res.status(409).json({error:m});else res.status(503).json({error:"user_status_update_temporarily_unavailable"});}});
 router.put("/users/:userId/roles",admin,async(req:Request,res:Response)=>{const p=ReplaceRolesSchema.safeParse(req.body),id=typeof req.params.userId==="string"?req.params.userId:"";if(!p.success||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)){res.status(400).json({error:"invalid_user_roles_input"});return;}try{const target=await options.repository.replaceRoles(req.principal!.organisationId!,req.principal!.subject,id,p.data.roles);if(!target){res.status(404).json({error:"platform_user_not_found"});return;}res.json({status:"roles_updated"});}catch(e){const m=e instanceof Error?e.message:"";if(m==="cannot_remove_last_super_admin"||m==="invalid_or_inactive_division")res.status(409).json({error:m});else res.status(503).json({error:"user_role_update_temporarily_unavailable"});}});
 return router;
}