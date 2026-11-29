import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { PostgresDatabase } from "../dist/database/postgres-database.js";
import { PostgresInvitationRepository } from "../dist/admin/user-invitations.js";

const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:4});
const database=new PostgresDatabase({connectionString:process.env.DATABASE_URL,maxConnections:2});
const provider="invitation-integration-oidc",organisationId=randomUUID(),adminId=randomUUID();
const adminSubject="invitation-admin-"+randomUUID();
const provisionedSubject="invited-user-"+randomUUID();
const revokedSubject="revoked-user-"+randomUUID();
const email="invite-"+randomUUID()+"@example.invalid";
try{
 await pool.query("INSERT INTO organisations(id,legal_name,slug) VALUES($1,'Invitation Integration Tenant',$2)",[organisationId,"invite-"+organisationId]);
 await pool.query("INSERT INTO platform_users(id,identity_provider,identity_subject,display_name,email) VALUES($1,$2,$3,'Invitation Admin',$4)",[adminId,provider,adminSubject,"invitation-admin-"+organisationId+"@example.invalid"]);
 await pool.query("INSERT INTO organisation_memberships(organisation_id,user_id,membership_status,joined_at) VALUES($1,$2,'active',now())",[organisationId,adminId]);
 const repo=new PostgresInvitationRepository(database,provider);
 const created=await repo.create(organisationId,adminSubject,{email,roles:[{role:"division_lead",divisionId:"software-engineering-digital-platforms"}],expiresInHours:72});
 assert.ok(created.id);assert.ok(Date.parse(created.expires_at)>Date.now());
 assert.equal((await repo.list(organisationId)).find(x=>x.id===created.id).status,"pending");
 const before=await pool.query("SELECT id FROM platform_users WHERE identity_provider=$1 AND identity_subject=$2",[provider,provisionedSubject]);
 assert.equal(before.rowCount,0,"invitation does not create an identity before admin verification");
 await assert.rejects(()=>repo.create(organisationId,adminSubject,{email,roles:[{role:"staff"}],expiresInHours:24}),/invitation_already_pending/);
 const tokenHash=createHash("sha256").update(created.invitationToken,"utf8").digest("hex");
 assert.equal(await repo.acceptByTokenHash(tokenHash,provisionedSubject,"wrong-"+email,"Verified Invitee"),null,"verified email must match invitation");
 const provisioned=await repo.acceptByTokenHash(tokenHash,provisionedSubject,email,"Verified Invitee");
 assert.equal(provisioned.email,email);assert.equal(provisioned.roles[0].role,"division_lead");
 const user=await pool.query("SELECT pu.email,pu.is_active,om.membership_status,ur.role,ur.division_id FROM platform_users pu JOIN organisation_memberships om ON om.user_id=pu.id JOIN user_roles ur ON ur.user_id=pu.id WHERE pu.id=$1",[provisioned.id]);
 assert.equal(user.rowCount,1);assert.equal(user.rows[0].email,email);assert.equal(user.rows[0].is_active,true);assert.equal(user.rows[0].membership_status,"active");assert.equal(user.rows[0].division_id,"software-engineering-digital-platforms");
 assert.equal((await repo.list(organisationId)).find(x=>x.id===created.id).status,"accepted");
 assert.equal(await repo.acceptByTokenHash(tokenHash,provisionedSubject,email,"Verified Invitee"),null,"accepted invitation cannot be replayed");
 const second=await repo.create(organisationId,adminSubject,{email:"revoked-"+email,roles:[{role:"staff"}],expiresInHours:24});
 assert.equal(await repo.revoke(organisationId,adminSubject,second.id),true);
 assert.equal((await repo.list(organisationId)).find(x=>x.id===second.id).status,"revoked");
 assert.equal(await repo.acceptByTokenHash(createHash("sha256").update(second.invitationToken,"utf8").digest("hex"),revokedSubject,"revoked-"+email,"Revoked Invitee"),null);
 process.stdout.write("PostgreSQL onboarding integration checks passed: tenant-scoped issuance, expiry metadata, duplicate prevention, email-match enforcement, role assignment, single-use acceptance, replay protection and revocation.\n");
}finally{
 await pool.query("DELETE FROM organisation_invitations WHERE organisation_id=$1",[organisationId]).catch(()=>undefined);
 await pool.query("DELETE FROM audit_events WHERE organisation_id=$1",[organisationId]).catch(()=>undefined);
 await pool.query("DELETE FROM user_roles WHERE user_id IN (SELECT user_id FROM organisation_memberships WHERE organisation_id=$1)",[organisationId]).catch(()=>undefined);
 await pool.query("DELETE FROM organisation_memberships WHERE organisation_id=$1",[organisationId]).catch(()=>undefined);
 await pool.query("DELETE FROM organisations WHERE id=$1",[organisationId]).catch(()=>undefined);
 await pool.query("DELETE FROM platform_users WHERE identity_provider=$1 AND (identity_subject=$2 OR identity_subject=$3 OR identity_subject=$4)",[provider,adminSubject,provisionedSubject,revokedSubject]).catch(()=>undefined);
 await database.close();await pool.end();
}
