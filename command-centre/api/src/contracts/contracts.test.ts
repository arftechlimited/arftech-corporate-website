import test from "node:test";
import assert from "node:assert/strict";
import {CreateContractSchema,UpdateContractSchema,CreateObligationSchema,CreateMilestoneSchema} from "./contracts.js";
const base={divisionId:"software-engineering",referenceCode:"CTR-001",counterpartyName:"Example Partner",title:"Technology services",contractType:"service"};
test("contract requires paired value and currency and valid dates",()=>{
 assert.equal(CreateContractSchema.safeParse({...base,contractValue:"1200.00"}).success,false);
 assert.equal(CreateContractSchema.safeParse({...base,effectiveDate:"2026-12-10",expiryDate:"2026-01-01"}).success,false);
 assert.equal(CreateContractSchema.safeParse({...base,contractValue:"1200.00",currency:"NGN"}).success,true);
});
test("internal contract status cannot imply legal execution without explicit state",()=>{
 assert.equal(UpdateContractSchema.safeParse({status:"executed"}).success,true);
 assert.equal(UpdateContractSchema.safeParse({status:"signed"}).success,false);
 assert.equal(UpdateContractSchema.safeParse({}).success,false);
});
test("obligations require responsible party",()=>{
 assert.equal(CreateObligationSchema.safeParse({title:"Deliver onboarding",responsibleParty:"arftech"}).success,true);
 assert.equal(CreateObligationSchema.safeParse({title:"Deliver onboarding",responsibleParty:"unknown"}).success,false);
});
test("milestone must belong to a contract or opportunity",()=>{
 const x={divisionId:"software-engineering",referenceCode:"MS-001",title:"Kick-off"};
 assert.equal(CreateMilestoneSchema.safeParse(x).success,false);
 assert.equal(CreateMilestoneSchema.safeParse({...x,opportunityId:"00000000-0000-4000-8000-000000000001"}).success,true);
});
