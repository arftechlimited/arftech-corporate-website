import { PostgresDatabase } from "../database/postgres-database.js";
import { generateApprovalEscalationReminders, generateCrmFollowUpReminders } from "./reminder-service.js";
async function main() {
 const connectionString=process.env.DATABASE_URL?.trim();
 if(!connectionString) throw new Error("DATABASE_URL is required; no reminders were generated");
 const db=new PostgresDatabase({connectionString,maxConnections:1,ssl:process.env.PGSSL==="true"});
 try {
  const crm=await generateCrmFollowUpReminders(db);
  const approvals=await generateApprovalEscalationReminders(db);
  process.stdout.write(`Reminder run complete. CRM reminders created: ${crm.created}. Approval stages escalated: ${approvals.approvalsEscalated}. Approval notifications created: ${approvals.notificationsCreated}.\n`);
 } finally { await db.close(); }
}
main().catch((error:unknown)=>{
 const message=error instanceof Error?error.message:"Unknown reminder job failure";
 process.stderr.write(`Reminder job failed: ${message}\n`); process.exitCode=1;
});
