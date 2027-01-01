import test from "node:test";
import assert from "node:assert/strict";
import { PostgresApprovalRepository, type ApprovalDatabase, type ApprovalTransaction } from "./postgres-approval-repository.js";

function fakeDatabase(handler: (sql: string, values: readonly unknown[]) => unknown[]) {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const query = async <Row>(sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    return { rows: handler(sql, values) as Row[] };
  };
  const tx: ApprovalTransaction = { query };
  const db: ApprovalDatabase = {
    query,
    transaction: async (work) => work(tx),
  };
  return { db, calls };
}

const scope = { organisationId: "123e4567-e89b-42d3-a456-426614174000", actorSubject: "finance-1", roles: ["finance"] };

test("approval submission verifies membership and writes request plus audit in one transaction", async () => {
  const { db, calls } = fakeDatabase((sql) => {
    if (sql.includes("SELECT u.id")) return [{ id: "123e4567-e89b-42d3-a456-426614174001" }];
    if (sql.includes("INSERT INTO approvals")) return [{
      id: "123e4567-e89b-42d3-a456-426614174002",
      approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-01",
      summary: "Equipment purchase", status: "pending",
      requested_by_user_id: "123e4567-e89b-42d3-a456-426614174001",
      assigned_to_user_id: null, decision_note: null, decided_by_user_id: null,
      decided_at: null, created_at: "2026-11-29T12:00:00.000Z",
    }];
    return [];
  });
  const repo = new PostgresApprovalRepository(db, () => "123e4567-e89b-42d3-a456-426614174099");
  const result = await repo.create(scope, {
    approvalType: "purchase", resourceType: "purchase_request",
    resourceId: "PR-01", summary: "Equipment purchase",
  });
  assert.equal(result.status, "pending");
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO audit_events")).length, 1);
  assert.equal(calls[0]?.values[0], scope.organisationId);
  assert.equal(calls[0]?.values[1], scope.actorSubject);
});

test("approval decision locks tenant record, blocks self-approval and only then writes audit", async () => {
  const { db, calls } = fakeDatabase((sql) => {
    if (sql.includes("SELECT u.id")) return [{ id: "123e4567-e89b-42d3-a456-426614174001" }];
    if (sql.includes("FROM approvals")) return [{
      id: "123e4567-e89b-42d3-a456-426614174002",
      approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-01",
      summary: "Equipment purchase", status: "pending",
      requested_by_user_id: "123e4567-e89b-42d3-a456-426614174001",
      assigned_to_user_id: null, decision_note: null, decided_by_user_id: null,
      decided_at: null, created_at: "2026-11-29T12:00:00.000Z",
    }];
    return [];
  });
  const repo = new PostgresApprovalRepository(db);
  const result = await repo.decide(scope, "123e4567-e89b-42d3-a456-426614174002", {
    decision: "approved", note: "Reviewed and approved",
  });
  assert.equal(result, null);
  assert.equal(calls.some((call) => call.sql.includes("UPDATE approvals")), false);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO audit_events")), false);
});

test("approval decision audit is inserted after successful update", async () => {
  const { db, calls } = fakeDatabase((sql) => {
    if (sql.includes("SELECT u.id")) return [{ id: "123e4567-e89b-42d3-a456-426614174001" }];
    if (sql.includes("FROM approvals")) return [{
      id: "123e4567-e89b-42d3-a456-426614174002",
      approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-01",
      summary: "Equipment purchase", status: "pending",
      requested_by_user_id: "123e4567-e89b-42d3-a456-426614174003",
      assigned_to_user_id: null, decision_note: null, decided_by_user_id: null,
      decided_at: null, created_at: "2026-11-29T12:00:00.000Z",
    }];
    if (sql.includes("UPDATE approvals")) return [{
      id: "123e4567-e89b-42d3-a456-426614174002",
      approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-01",
      summary: "Equipment purchase", status: "approved",
      requested_by_user_id: "123e4567-e89b-42d3-a456-426614174003",
      assigned_to_user_id: null, decision_note: "Within budget",
      decided_by_user_id: "123e4567-e89b-42d3-a456-426614174001",
      decided_at: "2026-11-29T12:30:00.000Z", created_at: "2026-11-29T12:00:00.000Z",
    }];
    return [];
  });
  const repo = new PostgresApprovalRepository(db);
  const result = await repo.decide(scope, "123e4567-e89b-42d3-a456-426614174002", {
    decision: "approved", note: "Within budget",
  });
  assert.equal(result?.status, "approved");
  const updateIndex = calls.findIndex((call) => call.sql.includes("UPDATE approvals"));
  const auditIndex = calls.findIndex((call) => call.sql.includes("INSERT INTO audit_events"));
  assert.ok(updateIndex >= 0 && auditIndex > updateIndex);
});

test("non-approver cannot call repository decision method", async () => {
  const { db, calls } = fakeDatabase(() => []);
  const repo = new PostgresApprovalRepository(db);
  await assert.rejects(() => repo.decide({ ...scope, roles: ["staff"] }, "123e4567-e89b-42d3-a456-426614174002", {
    decision: "rejected", note: "Insufficient justification",
  }), /approval_decision_role_required/);
  assert.equal(calls.length, 0);
});


test("assigned approval cannot be decided by a different approver", async () => {
  const { db, calls } = fakeDatabase((sql) => {
    if (sql.includes("SELECT u.id")) return [{ id: "123e4567-e89b-42d3-a456-426614174001" }];
    if (sql.includes("FROM approvals")) return [{
      id: "123e4567-e89b-42d3-a456-426614174002",
      approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-02",
      summary: "Restricted equipment purchase", status: "pending",
      requested_by_user_id: "123e4567-e89b-42d3-a456-426614174003",
      assigned_to_user_id: "123e4567-e89b-42d3-a456-426614174004",
      decision_note: null, decided_by_user_id: null, decided_at: null,
      created_at: "2026-11-29T12:00:00.000Z",
    }];
    return [];
  });
  const repo = new PostgresApprovalRepository(db);
  const result = await repo.decide(scope, "123e4567-e89b-42d3-a456-426614174002", {
    decision: "approved", note: "Reviewed and approved",
  });
  assert.equal(result, null);
  assert.equal(calls.find((call) => call.sql.includes("FROM approvals"))?.values[1], scope.organisationId);
  assert.equal(calls.some((call) => call.sql.includes("UPDATE approvals")), false);
  assert.equal(calls.some((call) => call.sql.includes("INSERT INTO audit_events")), false);
});

test("a repeated decision cannot update or audit an approval twice", async () => {
  let status: "pending" | "approved" = "pending";
  const { db, calls } = fakeDatabase((sql) => {
    if (sql.includes("SELECT u.id")) return [{ id: "123e4567-e89b-42d3-a456-426614174001" }];
    if (sql.includes("FROM approvals")) return [{
      id: "123e4567-e89b-42d3-a456-426614174002",
      approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-03",
      summary: "Equipment purchase", status,
      requested_by_user_id: "123e4567-e89b-42d3-a456-426614174003",
      assigned_to_user_id: null, decision_note: null, decided_by_user_id: null,
      decided_at: null, created_at: "2026-11-29T12:00:00.000Z",
    }];
    if (sql.includes("UPDATE approvals")) {
      if (status !== "pending") return [];
      status = "approved";
      return [{
        id: "123e4567-e89b-42d3-a456-426614174002",
        approval_type: "purchase", resource_type: "purchase_request", resource_id: "PR-03",
        summary: "Equipment purchase", status: "approved",
        requested_by_user_id: "123e4567-e89b-42d3-a456-426614174003",
        assigned_to_user_id: null, decision_note: "Within budget",
        decided_by_user_id: "123e4567-e89b-42d3-a456-426614174001",
        decided_at: "2026-11-29T12:30:00.000Z", created_at: "2026-11-29T12:00:00.000Z",
      }];
    }
    return [];
  });
  const repo = new PostgresApprovalRepository(db);
  const id = "123e4567-e89b-42d3-a456-426614174002";
  const first = await repo.decide(scope, id, { decision: "approved", note: "Within budget" });
  const second = await repo.decide(scope, id, { decision: "rejected", note: "Reconsidered" });
  assert.equal(first?.status, "approved");
  assert.equal(second, null);
  assert.equal(calls.filter((call) => call.sql.includes("UPDATE approvals")).length, 1);
  assert.equal(calls.filter((call) => call.sql.includes("INSERT INTO audit_events")).length, 1);
});

test("approval policy blocks decision by a role outside configured authority", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [{id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"purchase",resource_type:"purchase_request",resource_id:"PR-04",summary:"Purchase",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-11-29T12:00:00.000Z"}];
  if(sql.includes("FROM approval_policies")) return [{approver_roles:["executive"],active:true}];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide(scope,"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Reviewed"}),/approval_policy_role_required/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
});
test("approval policy listing is tenant scoped", async () => {
 const {db,calls}=fakeDatabase(sql=>sql.includes("FROM approval_policies")?[{approval_type:"purchase",approver_roles:["finance"],escalation_hours:24,active:true,updated_at:"2026-11-29T12:00:00.000Z"}]:[]);
 const repo=new PostgresApprovalRepository(db);
 const result=await repo.listPolicies(scope);
 assert.equal(result[0]?.approvalType,"purchase");
 assert.equal(calls[0]?.values[0],scope.organisationId);
});

test("an approval advances to the next configured stage without finalising", async () => {
 const pending={id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"purchase",resource_type:"purchase_request",resource_id:"PR-02",summary:"Two-stage purchase",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-11-29T12:00:00.000Z"};
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [pending];
  if(sql.includes("FROM approval_policies")) return [{approver_roles:["finance","executive"],active:true}];
  if(sql.includes("stage_number>$3")) return [{stage_number:2}];
  if(sql.includes("FROM approval_stages")) return [{id:"123e4567-e89b-42d3-a456-426614174010",stage_number:1,approver_roles:["finance"],assigned_to_user_id:null}];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 const result=await repo.decide(scope,"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Finance review complete"});
 assert.equal(result?.status,"pending");
 assert.equal((result as (typeof result & {currentStage?:number}))?.currentStage,2);
 assert.equal(calls.some(call=>call.sql.includes("approval.stage_approved")),true);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals SET status")),false);
});

test("financial ceiling rejects requests above the configured tenant currency limit", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [{id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"purchase",resource_type:"purchase_request",resource_id:"PR-20",summary:"High value purchase",amount:"250000.00",currency:"NGN",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-11-29T12:00:00.000Z"}];
  if(sql.includes("FROM approval_policy_financial_limits")) return [{currency:"NGN",max_amount:"200000.00",required_roles:["finance"]}];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide(scope,"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Reviewed purchase"}),/approval_amount_exceeds_authority_limit/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO audit_events")),false);
});

test("tiered authority blocks submissions above the highest configured ceiling", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approval_policy_financial_tiers")) return [
   {currency:"NGN",max_amount:"100000.00",required_roles:["finance"]},
   {currency:"NGN",max_amount:"500000.00",required_roles:["executive"]},
  ];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.create(scope,{approvalType:"purchase",resourceType:"purchase_request",resourceId:"PR-TIER-1",summary:"High value purchase",amount:"500000.01",currency:"NGN"}),/approval_amount_exceeds_authority_limit/);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO approvals")),false);
});

test("tiered authority requires the role assigned to the matching amount band", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [{id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"purchase",resource_type:"purchase_request",resource_id:"PR-TIER-2",summary:"Mid value purchase",amount:"500000.00",currency:"NGN",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-11-29T12:00:00.000Z"}];
  if(sql.includes("FROM approval_policies")) return [{approver_roles:["finance","executive"],active:true}];
  if(sql.includes("FROM approval_policy_financial_tiers")) return [
   {currency:"NGN",max_amount:"100000.00",required_roles:["finance"]},
   {currency:"NGN",max_amount:"1000000.00",required_roles:["executive"]},
  ];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide(scope,"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Reviewed mid-value purchase"}),/approval_financial_authority_required/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO audit_events")),false);
});


test("ID Finder second grant stage rejects the first Super Admin approving twice", async () => {
 const actorId="123e4567-e89b-42d3-a456-426614174001";
 const approvalId="123e4567-e89b-42d3-a456-426614174002";
 const pending={id:approvalId,approval_type:"idfinder_staff_grant",resource_type:"idfinder_staff_grant",resource_id:"grant-proposal-1",summary:"ID Finder staff grant",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-12-31T12:00:00.000Z"};
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:actorId}];
  if(sql.includes("FROM approvals")) return [pending];
  if(sql.includes("FROM approval_policies")) return [{approver_roles:["super_admin"],active:true}];
  if(sql.includes("SELECT decided_by_user_id FROM approval_stages")) return [{decided_by_user_id:actorId}];
  if(sql.includes("SELECT stage_number,approver_roles FROM approval_stages")) return [{stage_number:1,approver_roles:["super_admin"]},{stage_number:2,approver_roles:["super_admin"]}];
  if(sql.includes("FROM approval_stages")) return [{id:"123e4567-e89b-42d3-a456-426614174010",stage_number:2,approver_roles:["super_admin"],assigned_to_user_id:null}];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide({...scope,actorSubject:"super-admin-1",roles:["super_admin"]},approvalId,{decision:"approved",note:"Second review complete"}),/idfinder_grant_requires_two_distinct_super_admins/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approval_stages")),false);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO audit_events")),false);
});

test("ID Finder grant stages require the Super Admin role", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [{id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"idfinder_staff_grant",resource_type:"idfinder_staff_grant",resource_id:"grant-proposal-2",summary:"ID Finder staff grant",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-12-31T12:00:00.000Z"}];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide({...scope,roles:["executive"]},"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Review complete"}),/idfinder_grant_super_admin_required/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
});
 
test("ID Finder grant cannot be decided when its two-stage policy is missing", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [{id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"idfinder_staff_grant",resource_type:"idfinder_staff_grant",resource_id:"grant-proposal-3",summary:"ID Finder staff grant",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2026-12-31T12:00:00.000Z"}];
  if(sql.includes("FROM approval_stages")) return [];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide({...scope,roles:["super_admin"]},"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Review complete"}),/idfinder_grant_requires_two_super_admin_stages/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approval_stages")),false);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
});

test("generic approval submission rejects ID Finder grants without a persisted proposal digest", async () => {
 const {db,calls}=fakeDatabase(sql=>sql.includes("SELECT u.id")?[{id:"123e4567-e89b-42d3-a456-426614174001"}]:[]);
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.create({...scope,roles:["super_admin"]},{approvalType:"idfinder_staff_grant",resourceType:"idfinder_staff_grant",resourceId:"untrusted-resource-id",summary:"ID Finder staff grant"}),/idfinder_grant_proposal_required/);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO approvals")),false);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO approval_stages")),false);
});

test("ID Finder grant decision fails closed until its stored proposal digest is verified", async () => {
 const {db,calls}=fakeDatabase(sql=>{
  if(sql.includes("SELECT u.id")) return [{id:"123e4567-e89b-42d3-a456-426614174001"}];
  if(sql.includes("FROM approvals")) return [{id:"123e4567-e89b-42d3-a456-426614174002",approval_type:"idfinder_staff_grant",resource_type:"idfinder_staff_grant",resource_id:"legacy-unbound-grant",summary:"ID Finder staff grant",status:"pending",requested_by_user_id:"123e4567-e89b-42d3-a456-426614174003",assigned_to_user_id:null,decision_note:null,decided_by_user_id:null,decided_at:null,created_at:"2027-01-01T00:00:00.000Z"}];
  return [];
 });
 const repo=new PostgresApprovalRepository(db);
 await assert.rejects(()=>repo.decide({...scope,roles:["super_admin"]},"123e4567-e89b-42d3-a456-426614174002",{decision:"approved",note:"Reviewed and approved"}),/idfinder_grant_proposal_required/);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approval_stages")),false);
 assert.equal(calls.some(call=>call.sql.includes("UPDATE approvals")),false);
 assert.equal(calls.some(call=>call.sql.includes("INSERT INTO audit_events")),false);
});
