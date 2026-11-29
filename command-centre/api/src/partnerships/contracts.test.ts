import test from "node:test";
import assert from "node:assert/strict";
import { CreatePartnerSchema, CreateOpportunitySchema, CreateProposalSchema, UpdateProposalSchema } from "./contracts.js";

test("partner input rejects unbounded and malformed contact data",()=>{
  assert.equal(CreatePartnerSchema.safeParse({name:"Acme",partnerType:"technology",contactEmail:"bad"}).success,false);
  assert.equal(CreatePartnerSchema.safeParse({name:"Acme Systems",partnerType:"technology"}).success,true);
});
test("opportunity money requires value and ISO currency together",()=>{
  const base={divisionId:"software-engineering",referenceCode:"OPP-001",title:"Platform integration"};
  assert.equal(CreateOpportunitySchema.safeParse({...base,estimatedValue:"1000.00"}).success,false);
  assert.equal(CreateOpportunitySchema.safeParse({...base,estimatedValue:"1000.00",currency:"NGN"}).success,true);
  assert.equal(CreateOpportunitySchema.safeParse({...base,estimatedValue:1000,currency:"NGN"}).success,false);
});
test("proposal creation requires an opportunity and safe reference",()=>{
  const valid={opportunityId:"00000000-0000-4000-8000-000000000001",referenceCode:"PROP-001",title:"Integration proposal"};
  assert.equal(CreateProposalSchema.safeParse(valid).success,true);
  assert.equal(CreateProposalSchema.safeParse({...valid,referenceCode:"PROP 001"}).success,false);
});
test("proposal updates cannot be empty and status is enumerated",()=>{
  assert.equal(UpdateProposalSchema.safeParse({}).success,false);
  assert.equal(UpdateProposalSchema.safeParse({status:"approved"}).success,true);
  assert.equal(UpdateProposalSchema.safeParse({status:"signed"}).success,false);
});
