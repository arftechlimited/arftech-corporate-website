import assert from "node:assert/strict";
import test from "node:test";
import { capturePricingSnapshot } from "./transaction-price-snapshot.js";

const versionId = "11111111-1111-4111-8111-111111111111";
const snapshotId = "22222222-2222-4222-8222-222222222222";

test("captures the approved price in kobo and computes a quantity total", async () => {
  const calls: Array<{sql:string;values:readonly unknown[]}> = [];
  const tx = { query: async <Row>(sql:string,values:readonly unknown[]=[]):Promise<{rows:Row[]}> => {
    calls.push({sql,values});
    return {rows:[{id:snapshotId,unit_price_kobo:"1250",total_price_kobo:"3750"}] as Row[]};
  }};
  const result = await capturePricingSnapshot(tx,{
    transactionType:"store_order",transactionId:"ORDER-100",itemKey:"ITEM-100",
    priceVersionId:versionId,quantity:3,
  },()=>snapshotId);
  assert.deepEqual(result,{snapshotId,unitPriceKobo:1250,totalPriceKobo:3750});
  assert.equal(calls[0]?.values[4],3);
  assert.match(calls[0]?.sql??"",/FROM central_pricing_price_versions/);
});

test("returns the original snapshot on an identical retry", async () => {
  let call=0;
  const tx={query:async <Row>(sql:string):Promise<{rows:Row[]}>=>{
    call++;
    if(call===1)return {rows:[]};
    assert.match(sql,/FROM central_pricing_transaction_snapshots/);
    return {rows:[{id:snapshotId,price_version_id:versionId,quantity:2,unit_price_kobo:"500",total_price_kobo:"1000"}] as Row[]};
  }};
  const result=await capturePricingSnapshot(tx,{
    transactionType:"airtime",transactionId:"TX-200",itemKey:"AIRTIME_1000",
    priceVersionId:versionId,quantity:2,
  });
  assert.equal(result.snapshotId,snapshotId);
  assert.equal(call,2);
});

test("rejects an idempotency retry that changes price version or quantity", async () => {
  let call=0;
  const tx={query:async <Row>():Promise<{rows:Row[]}>=>{
    call++;
    if(call===1)return {rows:[]};
    return {rows:[{id:snapshotId,price_version_id:versionId,quantity:1,unit_price_kobo:"500",total_price_kobo:"500"}] as Row[]};
  }};
  await assert.rejects(capturePricingSnapshot(tx,{
    transactionType:"data",transactionId:"TX-300",itemKey:"DATA_PLAN",
    priceVersionId:versionId,quantity:2,
  }),/pricing_snapshot_idempotency_conflict/);
});

test("rejects invalid quantities before writing", async () => {
  let called=false;
  const tx={query:async <Row>():Promise<{rows:Row[]}>=>{called=true;return {rows:[]};}};
  await assert.rejects(capturePricingSnapshot(tx,{
    transactionType:"identity",transactionId:"TX-400",itemKey:"BVN_VERIFICATION",
    priceVersionId:versionId,quantity:0,
  }),/invalid_pricing_quantity/);
  assert.equal(called,false);
});
