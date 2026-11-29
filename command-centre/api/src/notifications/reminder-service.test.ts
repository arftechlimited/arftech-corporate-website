import test from "node:test";
import assert from "node:assert/strict";
import { generateApprovalEscalationReminders, generateCrmFollowUpReminders } from "./reminder-service.js";
test("CRM reminder job inserts due work using an idempotent database query",async()=>{
 let sql="";
 const db={transaction:async(work:(tx:{query:(query:string)=>Promise<{rows:{id:string}[]}>})=>Promise<unknown>)=>work({query:async(query:string)=>{sql=query;return{rows:[{id:"one"},{id:"two"}]};}})};
 const result=await generateCrmFollowUpReminders(db as never);
 assert.deepEqual(result,{created:2});
 assert.match(sql,/ON CONFLICT \(organisation_id,recipient_user_id,dedupe_key\) DO NOTHING/);
 assert.match(sql,/a\.completed_at IS NULL/); assert.match(sql,/interval '24 hours'/); assert.match(sql,/notification_delivery_attempts/);
});
test("approval escalation uses the active stage clock and is idempotent",async()=>{
 const statements:string[]=[];
 const db={transaction:async(work:(tx:{query:(query:string)=>Promise<{rows:{approval_id:string;stage_number:number;notification_id:string|null}[]}>})=>Promise<unknown>)=>work({query:async(query:string)=>{
  statements.push(query);
  if(query.includes("WITH overdue AS")) return {rows:[{approval_id:"approval-1",stage_number:2,notification_id:"notification-1"},{approval_id:"approval-1",stage_number:2,notification_id:"notification-2"}]};
  return {rows:[]};
 }})};
 const result=await generateApprovalEscalationReminders(db as never);
 assert.deepEqual(result,{approvalsEscalated:1,notificationsCreated:2});
 assert.match(statements[0]!,/pg_advisory_xact_lock/);
 assert.match(statements[1]!,/stage_approved/);
 assert.match(statements[1]!,/started\.stage_started_at <= now\(\) - make_interval/);
 assert.match(statements[1]!,/r\.role IN \('executive','super_admin'\)/);
 assert.match(statements[1]!,/approval-escalation:/);
 assert.match(statements[1]!,/event_type='escalated'/);
 assert.match(statements[1]!,/ON CONFLICT \(organisation_id,recipient_user_id,dedupe_key\) DO NOTHING/);
 assert.doesNotMatch(statements[1]!,/UPDATE approvals SET status/);
});
