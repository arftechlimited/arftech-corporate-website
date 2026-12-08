import assert from "node:assert/strict";
import test from "node:test";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import { CentralPricingRepository } from "./central-pricing-repository.js";

function fakeDatabase(handler: (sql:string, values:readonly unknown[])=>Record<string,unknown>[] = () => []) {
  const calls: Array<{sql:string;values:readonly unknown[]}> = [];
  const query = async <Row>(sql:string, values:readonly unknown[]=[]):Promise<{rows:Row[]}> => {
    calls.push({sql,values});
    return {rows:handler(sql,values) as Row[]};
  };
  const tx:ApprovalTransaction={query};
  const db:ApprovalDatabase={query,transaction:async work=>work(tx)};
  return {db,calls};
}

test("proposal stores calculated customer price in integer kobo and appends audit event",async()=>{
  const {db,calls}=fakeDatabase(sql=>{
    if(sql.includes("SELECT u.id FROM platform_users")) return [{id:"actor-db-id"}];
    if(sql.includes("INSERT INTO central_pricing_proposals")) return [{
      id:"11111111-1111-4111-8111-111111111111",item_key:"BVN_VERIFICATION",
      service_category:"identity",supplier_cost_kobo:"1500",markup_method:"fixed",
      markup_value:"500",customer_price_kobo:"2000",status:"pending",
      proposed_by:"admin-a",decided_by:null,created_at:new Date("2026-01-01T00:00:00Z"),
    }];
    return [];
  });
  const repository=new CentralPricingRepository(db,()=> "11111111-1111-4111-8111-111111111111");
  const proposal=await repository.propose("admin-a",{
    itemKey:"BVN_VERIFICATION",category:"identity",supplierCostKobo:1500,
    rule:{method:"fixed",fixedMarkupKobo:500},
  });
  assert.equal(proposal.customerPriceKobo,2000);
  const insert=calls.find(call=>call.sql.includes("INSERT INTO central_pricing_proposals"));
  assert.ok(insert);
  assert.equal(insert.values[6],2000);
  assert.ok(calls.some(call=>call.sql.includes("INSERT INTO central_pricing_audit_events")));
});

test("proposal cannot be approved by the same administrator who proposed it",async()=>{
  const {db,calls}=fakeDatabase(sql=>{
    if(sql.includes("SELECT u.id FROM platform_users")) return [{id:"admin-db-id"}];
    if(sql.includes("SELECT * FROM central_pricing_proposals")) return [{
      id:"22222222-2222-4222-8222-222222222222",item_key:"NIN_VERIFICATION",
      service_category:"identity",supplier_cost_kobo:"10000",markup_method:"percentage",
      markup_value:"500",customer_price_kobo:"10500",status:"pending",
      proposed_by:"admin-a",decided_by:null,created_at:new Date(),
    }];
    return [];
  });
  const repository=new CentralPricingRepository(db);
  await assert.rejects(
    repository.decide("admin-a","22222222-2222-4222-8222-222222222222","approved","Reviewed"),
    /pricing_independent_approver_required/,
  );
  assert.equal(calls.some(call=>call.sql.includes("UPDATE central_pricing_items")),false);
});

test("a different administrator can approve and activate the proposal",async()=>{
  const {db,calls}=fakeDatabase(sql=>{
    if(sql.includes("SELECT u.id FROM platform_users")) return [{id:"approver-db-id"}];
    if(sql.includes("SELECT * FROM central_pricing_proposals")) return [{
      id:"33333333-3333-4333-8333-333333333333",item_key:"NIN_VERIFICATION",
      service_category:"identity",supplier_cost_kobo:"10000",markup_method:"percentage",
      markup_value:"500",customer_price_kobo:"10500",status:"pending",
      proposed_by:"admin-a",decided_by:null,created_at:new Date(),
    }];
    if(sql.includes("SELECT version FROM central_pricing_items")) return [{version:2}];
    return [];
  });
  const repository=new CentralPricingRepository(db);
  const result=await repository.decide("admin-b","33333333-3333-4333-8333-333333333333","approved","Reviewed");
  assert.deepEqual(result,{proposalId:"33333333-3333-4333-8333-333333333333",status:"approved"});
  const activation=calls.find(call=>call.sql.includes("INSERT INTO central_pricing_items"));
  assert.ok(activation);
  assert.equal(activation.values[7],"admin-a");
  assert.equal(activation.values[8],"admin-b");
});

test("pricing roles can retrieve a bounded proposal queue with private cost fields",async()=>{
  const {db,calls}=fakeDatabase(sql=>{
    if(sql.includes("SELECT u.id FROM platform_users")) return [{id:"actor-db-id"}];
    if(sql.includes("FROM central_pricing_proposals")) return [{
      id:"44444444-4444-4444-8444-444444444444",item_key:"AIRTIME:100:50",
      service_category:"airtime",supplier_cost_kobo:"5000",markup_method:"percentage",
      markup_value:"200",customer_price_kobo:"5100",status:"pending",
      proposed_by:"editor-a",decided_by:null,created_at:new Date("2026-01-01T00:00:00Z"),
    }];
    return [];
  });
  const repository=new CentralPricingRepository(db);
  const proposals=await repository.listProposals("approver-a");
  assert.equal(proposals.length,1);
  assert.equal(proposals[0]?.supplierCostKobo,5000);
  assert.equal(proposals[0]?.customerPriceKobo,5100);
  assert.match(calls.find(call=>call.sql.includes("FROM central_pricing_proposals"))?.sql??"",/LIMIT 250/);
});

test("canonical airtime keys accept only provider network codes and supported face values",async()=>{
  const {db}=fakeDatabase(sql=>sql.includes("SELECT u.id FROM platform_users")?[{id:"editor-db-id"}]:[]);
  const repository=new CentralPricingRepository(db);
  await assert.rejects(repository.propose("editor",{itemKey:"AIRTIME:MTN:100",category:"airtime",supplierCostKobo:10000,rule:{method:"percentage",percentageBps:200}}),/invalid_airtime_pricing_item_key/);
  await assert.rejects(repository.propose("editor",{itemKey:"AIRTIME:100:25",category:"airtime",supplierCostKobo:2500,rule:{method:"percentage",percentageBps:200}}),/invalid_airtime_pricing_item_key/);
  await assert.rejects(repository.propose("editor",{itemKey:"AIRTIME:104:100",category:"airtime",supplierCostKobo:10000,rule:{method:"percentage",percentageBps:200}}),/invalid_airtime_pricing_item_key/);
});

test("canonical data keys require an actual Arewa network identifier and provider bundle code",async()=>{
  const {db}=fakeDatabase(sql=>sql.includes("SELECT u.id FROM platform_users")?[{id:"editor-db-id"}]:[]);
  const repository=new CentralPricingRepository(db);
  await assert.rejects(repository.propose("editor",{itemKey:"DATA:MTN:MTN-1GB",category:"data",supplierCostKobo:10000,rule:{method:"percentage",percentageBps:500}}),/invalid_data_pricing_item_key/);
  await assert.rejects(repository.propose("editor",{itemKey:"DATA:MTN-DATA:",category:"data",supplierCostKobo:10000,rule:{method:"percentage",percentageBps:500}}),/invalid_data_pricing_item_key/);
  await assert.rejects(repository.propose("editor",{itemKey:"DATA:MTN-DATA:MTN_1GB",category:"airtime",supplierCostKobo:10000,rule:{method:"percentage",percentageBps:500}}),/invalid_airtime_pricing_item_key/);
});

test("identity catalogue keys remain limited to the two existing verification entries",async()=>{
  const {db}=fakeDatabase();
  const repository=new CentralPricingRepository(db);
  await assert.rejects(repository.propose("editor",{itemKey:"NIN_SLIP",category:"identity",supplierCostKobo:10000,rule:{method:"fixed",fixedMarkupKobo:500}}),/invalid_identity_pricing_item_key/);
});

test("provider-backed airtime and data keys are accepted in canonical form",async()=>{
  const {db,calls}=fakeDatabase(sql=>{
    if(sql.includes("SELECT u.id FROM platform_users")) return [{id:"editor-db-id"}];
    if(sql.includes("INSERT INTO central_pricing_proposals")) return [{
      id:"55555555-5555-4555-8555-555555555555",item_key:"DATA:MTN-DATA:MTN_1GB_30D",
      service_category:"data",supplier_cost_kobo:"10000",markup_method:"percentage",
      markup_value:"500",customer_price_kobo:"10500",status:"pending",
      proposed_by:"editor",decided_by:null,created_at:new Date("2026-01-01T00:00:00Z"),
    }];
    return [];
  });
  const repository=new CentralPricingRepository(db);
  await repository.propose("editor",{itemKey:"AIRTIME:100:50",category:"airtime",supplierCostKobo:5000,rule:{method:"percentage",percentageBps:200}});
  await repository.propose("editor",{itemKey:"DATA:MTN-DATA:MTN_1GB_30D",category:"data",supplierCostKobo:10000,rule:{method:"percentage",percentageBps:500}});
  assert.equal(calls.filter(call=>call.sql.includes("INSERT INTO central_pricing_proposals")).length,2);
});
