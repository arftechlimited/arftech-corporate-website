import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { createStoreFulfilmentRouter, nairaToKobo } from "./routes.js";

const orderId = "11111111-1111-4111-8111-111111111111";

async function withServer(
  router: ReturnType<typeof createStoreFulfilmentRouter>,
  run: (base: string) => Promise<void>,
  roles: Array<"super_admin"|"executive"|"division_lead"|"project_manager"|"finance"|"staff"|"client_partner"> = ["super_admin"],
) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.principal = { subject: "staff-e2e", roles, divisionIds: [], projectIds: [] };
    next();
  });
  app.use("/api", router);
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test_server_address_unavailable");
  try { await run("http://127.0.0.1:" + address.port); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test("naira fee conversion uses exact integer kobo", () => {
  assert.equal(nairaToKobo("12.50"), 1250);
  assert.equal(nairaToKobo("100"), 10000);
  assert.throws(() => nairaToKobo("0"));
  assert.throws(() => nairaToKobo("1.001"));
});

test("staff delivery queue proxy authenticates and returns pending orders", async () => {
  let headers: Headers | undefined;
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "x".repeat(48),
    fetcher: async (_input, init) => {
      headers = new Headers(init?.headers);
      return new Response(JSON.stringify({orders:[{id:orderId,checkout_type:"guest"}]}), {status:200});
    },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/orders");
    assert.equal(response.status, 200);
    const data = await response.json() as {orders:Array<{id:string}>};
    assert.equal(data.orders?.[0]?.id, orderId);
  }, ["staff"]);
  assert.equal(headers?.get("x-arftech-store-operations-secret"), "x".repeat(48));
});


test("staff dispatch queue reads only the protected paid-order dispatch endpoint", async () => {
  let calledUrl = "";
  let sentHeaders: Headers | undefined;
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "d".repeat(48),
    fetcher: async (input, init) => {
      calledUrl = String(input);
      sentHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({
        orders: [{ id: orderId, order_number: "ARF-STORE-PAID-0001", items: [] }],
        readOnly: true,
      }), { status: 200 });
    },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/dispatch-queue");
    assert.equal(response.status, 200);
    const data = await response.json() as { orders: Array<{ order_number: string }>; readOnly: boolean };
    assert.equal(data.orders[0]?.order_number, "ARF-STORE-PAID-0001");
    assert.equal(data.readOnly, true);
  }, ["staff"]);
  assert.equal(calledUrl, "https://api.arftech.com.ng/api/internal/store/dispatch-queue");
  assert.equal(sentHeaders?.get("x-arftech-store-operations-secret"), "d".repeat(48));
});

test("staff receipt status reads the current customer-platform outbox", async () => {
  let calledUrl = "";
  let sentHeaders: Headers | undefined;
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "r".repeat(48),
    fetcher: async (input, init) => {
      calledUrl = String(input);
      sentHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ receipts: [{
        id: orderId, order_id: orderId, order_number: "ARF-STORE-0001",
        receipt_type: "customer", recipient_email: "buyer@example.com",
        status: "sent", attempts: 1, sent_at: "2026-12-11T10:00:00.000Z",
      }] }), { status: 200 });
    },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/receipt-status");
    assert.equal(response.status, 200);
    const data = await response.json() as { receipts: Array<{ orderNumber: string; receiptType: string; status: string }> };
    assert.equal(data.receipts[0]?.orderNumber, "ARF-STORE-0001");
    assert.equal(data.receipts[0]?.receiptType, "customer");
    assert.equal(data.receipts[0]?.status, "sent");
  }, ["staff"]);
  assert.equal(calledUrl, "https://api.arftech.com.ng/api/internal/store/receipts");
  assert.equal(sentHeaders?.get("x-arftech-store-operations-secret"), "r".repeat(48));
});

test("staff can issue a guest quote in kobo and only claim evidence-backed ETA", async () => {
  let calledUrl = "";
  let sent: Record<string, unknown> = {};
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "y".repeat(48),
    fetcher: async (input, init) => {
      calledUrl = String(input);
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({order:{id:orderId,delivery_quote_status:"quoted"}}), {status:200});
    },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"guest",amountNaira:"12.50",provider:"ARFTECH Logistics",service:"Standard",eta:"2 days",etaEvidence:"carrier-ref-2026",validForMinutes:30}),
    });
    assert.equal(response.status, 200);
  }, ["division_lead"]);
  assert.equal(calledUrl, "https://api.arftech.com.ng/api/internal/store/orders/" + orderId + "/delivery-quote");
  assert.equal(sent.amountKobo, 1250);
  assert.equal(sent.etaVerified, true);
  assert.equal(sent.etaEvidence, "carrier-ref-2026");
});

test("staff customer quote uses authenticated-order route; ETA without evidence is rejected", async () => {
  let calledUrl = "";
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "z".repeat(48),
    fetcher: async input => {
      calledUrl = String(input);
      return new Response(JSON.stringify({order:{id:orderId}}), {status:200});
    },
  });
  await withServer(router, async base => {
    const invalid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express",eta:"tomorrow"}),
    });
    assert.equal(invalid.status,400);
    const missingEta = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express"}),
    });
    assert.equal(missingEta.status,400);
    const valid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express",eta:"2 business days",etaEvidence:"verified carrier confirmation"}),
    });
    assert.equal(valid.status,200);
  });
  assert.equal(calledUrl, "https://api.arftech.com.ng/api/internal/store/customer-orders/" + orderId + "/delivery-quote");
});

test("non-fulfilment role and missing operations secret fail closed", async () => {
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "",
  });
  await withServer(router, async base => {
    const forbidden = await fetch(base + "/api/store-fulfilment/orders");
    assert.equal(forbidden.status,403);
  }, ["client_partner"]);
  await withServer(router, async base => {
    const unavailable = await fetch(base + "/api/store-fulfilment/orders");
    assert.equal(unavailable.status,503);
  }, ["staff"]);
});


test("senior staff can manage Normal state-pair rates in integer kobo", async () => {
  const calls: Array<{sql:string;values:readonly unknown[]}> = [];
  const database = { query: async <Row = Record<string, unknown>>(sql:string, values:readonly unknown[] = []): Promise<{rows:Row[]}> => {
    calls.push({sql,values});
    return { rows: [{ id: orderId, dispatch_state:"KATSINA", destination_state:"KANO", amount_kobo:325000, eta_label:"2-3 business days", eta_verified:true, is_active:true }] as Row[] };
  } };
  const router = createStoreFulfilmentRouter({ database, operationsSecret:"r".repeat(40) });
  await withServer(router, async base => {
    const denied = await fetch(base + "/api/store-fulfilment/delivery-rates", { headers:{} });
    assert.equal(denied.status,200);
    const saved = await fetch(base + "/api/store-fulfilment/delivery-rates", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({dispatchState:"Katsina",destinationState:"Kano",amountNaira:"3250",etaLabel:"2-3 business days",etaEvidence:"verified carrier route ref",reason:"Approved delivery price adjustment"}),
    });
    assert.equal(saved.status,200);
    const payload = await saved.json() as {rate:{amount_kobo:number}};
    assert.equal(payload.rate.amount_kobo,325000);
  }, ["super_admin"]);
  assert.match(calls[0]!.sql,/SELECT id, dispatch_state/);
  assert.match(calls[1]!.sql,/ON CONFLICT/);
  assert.equal(calls[1]!.values[0],"KATSINA");
  assert.equal(calls[1]!.values[1],"KANO");
  assert.equal(calls[1]!.values[2],"");
  assert.equal(calls[1]!.values[3],"");
  assert.equal(calls[1]!.values[4],325000);
});

test("national delivery profiles and classifications are visible only to rate managers and save with audit reasons", async () => {
  const calls: Array<{sql:string;values:unknown[]}> = [];
  const database = { query: async <Row = Record<string, unknown>>(sql:string,values:unknown[]=[]): Promise<{rows:Row[]}> => {
    calls.push({sql,values});
    return {rows:[{dispatch_state:"FCT",local_fee_kobo:270000,neighbouring_fee_kobo:600000,other_fee_kobo:700000,far_distance_fee_kobo:800000,category:"local"}] as Row[]};
  }};
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    const denied=await fetch(base+"/api/store-fulfilment/national-pricing");
    assert.equal(denied.status,403);
  },["staff"]);
  await withServer(router,async base=>{
    const loaded=await fetch(base+"/api/store-fulfilment/national-pricing");
    assert.equal(loaded.status,200);
    const profile=await fetch(base+"/api/store-fulfilment/national-pricing/profiles/FCT",{
      method:"PATCH",headers:{"content-type":"application/json"},
      body:JSON.stringify({localFeeNaira:"2700",neighbouringFeeNaira:"6000",otherFeeNaira:"7000",farDistanceFeeNaira:"8000",reason:"Approved national delivery fee review"}),
    });
    assert.equal(profile.status,200);
    const categories=await fetch(base+"/api/store-fulfilment/national-pricing/classifications/FCT",{
      method:"PUT",headers:{"content-type":"application/json"},
      body:JSON.stringify({assignments:[{destinationState:"FCT",category:"local"},{destinationState:"KADUNA",category:"neighbouring"}],reason:"Verified neighbouring state classification"}),
    });
    assert.equal(categories.status,200);
  },["super_admin"]);
  assert.equal(calls.length,5);
  assert.match(calls[3]!.sql,/store_delivery_pricing_audit/);
  assert.equal(calls[3]!.values[1],270000);
  assert.equal(calls[3]!.values[5],"Approved national delivery fee review");
  assert.match(calls[4]!.sql,/store_delivery_state_categories/);
  assert.match(calls[4]!.sql,/store_delivery_pricing_audit/);
});

test("private national delivery quote canonicalises FCT aliases and resolves the active profile", async () => {
  const calls:Array<{sql:string;values:unknown[]}>=[];
  const database={query:async <Row=Record<string,unknown>>(sql:string,values:unknown[]=[]):Promise<{rows:Row[]}>=>{
    calls.push({sql,values});
    if(sql.includes("store_delivery_state_rates"))return {rows:[]};
    return {rows:[{dispatch_state:"FCT",category:"local",profile_active:true,route_active:true,local_fee_kobo:270000}] as Row[]};
  }};
  const secret="s".repeat(48),router=createStoreFulfilmentRouter({database,operationsSecret:secret});
  await withServer(router,async base=>{
    const denied=await fetch(base+"/api/internal/store/delivery-quote",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({dispatchState:"FCT",destinationState:"FCT"})});
    assert.equal(denied.status,401);
    const response=await fetch(base+"/api/internal/store/delivery-quote",{
      method:"POST",headers:{"content-type":"application/json","x-arftech-store-operations-secret":secret},
      body:JSON.stringify({dispatchState:"Federal Capital Territory",destinationState:"FCT",destinationLga:"Abuja Municipal"}),
    });
    assert.equal(response.status,200);
    const payload=await response.json() as {quote:{amountKobo:number;category:string}};
    assert.equal(payload.quote.amountKobo,270000);
    assert.equal(payload.quote.category,"local");
  });
  assert.deepEqual(calls[0]!.values,["FCT","FCT","Abuja Municipal"]);
  assert.deepEqual(calls[1]!.values,["FCT","FCT"]);
});

test("Normal delivery rate writes reject unverified ETA and non-senior roles", async () => {
  let writes = 0;
  const database = { query: async <Row = Record<string, unknown>>(): Promise<{rows:Row[]}> => { writes += 1; return { rows: [] }; } };
  const router = createStoreFulfilmentRouter({ database });
  await withServer(router, async base => {
    const denied = await fetch(base + "/api/store-fulfilment/delivery-rates", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({dispatchState:"Katsina",destinationState:"Kano",amountNaira:"2000"}),
    });
    assert.equal(denied.status,403);
  }, ["staff"]);
  await withServer(router, async base => {
    const invalid = await fetch(base + "/api/store-fulfilment/delivery-rates", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({dispatchState:"Katsina",destinationState:"Kano",amountNaira:"2000",etaLabel:"tomorrow",etaEvidence:"short"}),
    });
    assert.equal(invalid.status,400);
  });
  assert.equal(writes,0);
});

test("private rate feed requires the operations secret and returns active rates only", async () => {
  let sql = "";
  const database = { query: async <Row = Record<string, unknown>>(statement:string): Promise<{rows:Row[]}> => { sql = statement; return { rows:[{dispatch_state:"KATSINA",destination_state:"KANO",amount_kobo:325000}] as Row[] }; } };
  const secret = "s".repeat(48);
  const router = createStoreFulfilmentRouter({ database, operationsSecret:secret });
  await withServer(router, async base => {
    const denied = await fetch(base + "/api/internal/store/delivery-rates");
    assert.equal(denied.status,401);
    const allowed = await fetch(base + "/api/internal/store/delivery-rates", {headers:{"x-arftech-store-operations-secret":secret}});
    assert.equal(allowed.status,200);
    const data = await allowed.json() as {rates:Array<{amount_kobo:number}>};
    assert.equal(data.rates[0]!.amount_kobo,325000);
  });
  assert.match(sql,/is_active = true/);
});


test("collection points remain pending and require senior approval before activation", async () => {
  const calls: Array<{sql:string;values:readonly unknown[]}> = [];
  const database = { query: async <Row = Record<string, unknown>>(sql:string, values:readonly unknown[] = []): Promise<{rows:Row[]}> => {
    calls.push({sql,values});
    return { rows:[{id:orderId,name:"Zaria collection hub",status:"pending_approval",is_active:false}] as Row[] };
  } };
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    const created=await fetch(base+"/api/store-fulfilment/collection-points",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Zaria collection hub",address:"Main road, Zaria",city:"Zaria",state:"Kaduna"})});
    assert.equal(created.status,201);
    const payload=await created.json() as {collectionPoint:{status:string;is_active:boolean}};
    assert.equal(payload.collectionPoint.status,"pending_approval");
    assert.equal(payload.collectionPoint.is_active,false);
    const approved=await fetch(base+"/api/store-fulfilment/collection-points/"+orderId+"/status",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({status:"approved"})});
    assert.equal(approved.status,200);
  });
  assert.match(calls[0]!.sql,/INSERT INTO public.store_collection_points/);
  assert.match(calls[1]!.sql,/is_active=\(\$2='approved'\)/);
});

test("logistics partners are registered inactive and senior approval activates them", async () => {
  const calls: Array<{sql:string;values:readonly unknown[]}> = [];
  const database = { query: async <Row = Record<string, unknown>>(sql:string, values:readonly unknown[] = []): Promise<{rows:Row[]}> => {
    calls.push({sql,values});
    return { rows:[{id:orderId,display_name:"Northern Courier",status:"pending_review",is_active:false}] as Row[] };
  } };
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    const created=await fetch(base+"/api/store-fulfilment/logistics-partners",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({legalName:"Northern Courier Limited",displayName:"Northern Courier",serviceAreas:["Kaduna","Kano"],serviceLevels:["normal","fast"],contactName:"Operations Desk",contactPhone:"+2348000000000"})});
    assert.equal(created.status,201);
    const payload=await created.json() as {logisticsPartner:{status:string;is_active:boolean}};
    assert.equal(payload.logisticsPartner.status,"pending_review");
    assert.equal(payload.logisticsPartner.is_active,false);
    const approved=await fetch(base+"/api/store-fulfilment/logistics-partners/"+orderId+"/status",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({status:"approved"})});
    assert.equal(approved.status,200);
  });
  assert.match(calls[0]!.sql,/INSERT INTO public.store_logistics_partners/);
  assert.match(calls[1]!.sql,/is_active=\(\$2='approved'\)/);
});

test("ordinary staff cannot register or approve collection points or logistics partners", async () => {
  let writes=0;
  const database={query:async <Row = Record<string,unknown>>():Promise<{rows:Row[]}>=>{writes++;return {rows:[]};}};
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    for(const path of ["/api/store-fulfilment/collection-points","/api/store-fulfilment/logistics-partners"]){
      const response=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
      assert.equal(response.status,403);
    }
  },["staff"]);
  assert.equal(writes,0);
});


test("bulk delivery agreements require approval and exact customer, route, service and quantity match", async () => {
  const calls:Array<{sql:string;values:readonly unknown[]}>=[];
  const database={query:async <Row=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<{rows:Row[]}>=>{
    calls.push({sql,values});
    if(sql.includes("INSERT INTO public.store_delivery_agreements")) return {rows:[{id:orderId,agreement_code:"AGR-NORTH-01",status:"pending_approval",is_active:false}] as Row[]};
    if(sql.includes("UPDATE public.store_delivery_agreements")) return {rows:[{id:orderId,agreement_code:"AGR-NORTH-01",status:"approved",is_active:true}] as Row[]};
    if(sql.includes("SELECT id,agreement_code")) return {rows:[{id:orderId,agreement_code:"AGR-NORTH-01",rate_per_unit_kobo:"2500",fixed_fee_kobo:"0",total_kobo:"25000"}] as Row[]};
    return {rows:[]};
  }};
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    const created=await fetch(base+"/api/store-fulfilment/delivery-agreements",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
      agreementCode:"AGR-NORTH-01",customerReference:"CUSTOMER-ACME",customerName:"Acme Supplies",
      dispatchState:"Kaduna",destinationState:"Kano",serviceLevel:"normal",minimumUnits:10,
      maximumUnits:100,ratePerUnitNaira:"25",fixedFeeNaira:"0",validFrom:"2026-12-01",validUntil:"2027-12-01"
    })});
    assert.equal(created.status,201);
    const createdPayload=await created.json() as {agreement:{status:string;is_active:boolean}};
    assert.equal(createdPayload.agreement.status,"pending_approval");
    assert.equal(createdPayload.agreement.is_active,false);
    const approved=await fetch(base+"/api/store-fulfilment/delivery-agreements/"+orderId+"/status",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({status:"approved"})});
    assert.equal(approved.status,200);
    const quote=await fetch(base+"/api/store-fulfilment/bulk-delivery-quote",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
      agreementCode:"AGR-NORTH-01",customerReference:"CUSTOMER-ACME",dispatchState:"Kaduna",
      destinationState:"Kano",serviceLevel:"normal",quantity:10
    })});
    assert.equal(quote.status,200);
    const payload=await quote.json() as {quote:{total_kobo:string;quantity:number}};
    assert.equal(payload.quote.total_kobo,"25000");
    assert.equal(payload.quote.quantity,10);
  });
  assert.match(calls[0]!.sql,/INSERT INTO public.store_delivery_agreements/);
  assert.match(calls[1]!.sql,/approved_by=CASE WHEN/);
  assert.match(calls[2]!.sql,/status='approved' AND is_active=true/);
  assert.match(calls[2]!.sql,/CURRENT_DATE BETWEEN valid_from AND valid_until/);
  assert.deepEqual(calls[2]!.values,["AGR-NORTH-01","CUSTOMER-ACME","KADUNA","KANO","","","normal",10]);
});

test("bulk delivery quote fails closed when no approved agreement matches", async () => {
  const database={query:async <Row=Record<string,unknown>>():Promise<{rows:Row[]}>=>({rows:[]})};
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    const response=await fetch(base+"/api/store-fulfilment/bulk-delivery-quote",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
      agreementCode:"AGR-NORTH-01",customerReference:"CUSTOMER-OTHER",dispatchState:"Kaduna",
      destinationState:"Kano",serviceLevel:"normal",quantity:10
    })});
    assert.equal(response.status,409);
    const payload=await response.json() as {error:string};
    assert.equal(payload.error,"no_matching_approved_delivery_agreement");
  },["staff"]);
});


test("public collection point directory exposes only safe approved active fields without operations credentials", async () => {
  const calls:string[]=[];
  const database={query:async <Row=Record<string,unknown>>(sql:string):Promise<{rows:Row[]}>=>{
    calls.push(sql);
    return {rows:[{id:orderId,name:"Zaria Hub",address:"Central area",city:"Zaria",state:"KADUNA",postcode:"901101",operating_hours:"Mon-Fri"}] as Row[]};
  }};
  const router=createStoreFulfilmentRouter({database});
  await withServer(router,async base=>{
    const response=await fetch(base+"/api/store/collection-points");
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"no-store");
    const payload=await response.json() as {collectionPoints:Array<Record<string,unknown>>};
    assert.equal(payload.collectionPoints.length,1);
    assert.equal(payload.collectionPoints[0]?.name,"Zaria Hub");
    assert.equal("legal_name" in payload.collectionPoints[0]! ,false);
  });
  assert.match(calls[0]!,/status='approved' AND is_active=true/);
  assert.match(calls[0]!,/SELECT id,name,address,city,state,postcode,operating_hours/);
});

test("internal collection point feed requires operations secret and returns approved active points only", async () => {
  const calls:string[]=[];
  const database={query:async <Row=Record<string,unknown>>(sql:string):Promise<{rows:Row[]}>=>{
    calls.push(sql);
    return {rows:[{id:orderId,name:"Zaria Hub",state:"KADUNA"}] as Row[]};
  }};
  const secret="s".repeat(48);
  const router=createStoreFulfilmentRouter({database,operationsSecret:secret});
  await withServer(router,async base=>{
    const denied=await fetch(base+"/api/internal/store/collection-points");
    assert.equal(denied.status,401);
    const allowed=await fetch(base+"/api/internal/store/collection-points",{headers:{"x-arftech-store-operations-secret":secret}});
    assert.equal(allowed.status,200);
    const payload=await allowed.json() as {collectionPoints:Array<{id:string}>};
    assert.equal(payload.collectionPoints[0]?.id,orderId);
  });
  assert.match(calls[0]!,/status='approved' AND is_active=true/);
  assert.match(calls[0]!,/status,is_active/);
});

test("internal logistics partner feed returns only approved active partners", async () => {
  const calls:string[]=[];
  const secret="p".repeat(48);
  const database={query:async <Row=Record<string,unknown>>(sql:string):Promise<{rows:Row[]}>=>{
    calls.push(sql);
    return {rows:[{id:orderId,display_name:"Northern Courier",service_levels:["normal"]}] as Row[]};
  }};
  const router=createStoreFulfilmentRouter({database,operationsSecret:secret});
  await withServer(router,async base=>{
    const response=await fetch(base+"/api/internal/store/logistics-partners",{headers:{"x-arftech-store-operations-secret":secret}});
    assert.equal(response.status,200);
    const payload=await response.json() as {logisticsPartners:Array<{id:string}>};
    assert.equal(payload.logisticsPartners[0]?.id,orderId);
  });
  assert.match(calls[0]!,/status='approved' AND is_active=true/);
  assert.match(calls[0]!,/status,is_active/);
});

test("staff may submit a zero delivery quote for backend verification of free-shipping eligibility", async () => {
  let sent: Record<string, unknown> = {};
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "f".repeat(48),
    fetcher: async (_input, init) => {
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({order:{id:orderId,delivery_quote_status:"quoted"}}), {status:200});
    },
  });
  await withServer(router, async base => {
    const paidAsFree = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"10",provider:"ARFTECH",service:"Free shipping",eta:"2 business days",etaEvidence:"verified carrier confirmation"}),
    });
    assert.equal(paidAsFree.status,400);
    const freeAsPaid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"0",provider:"ARFTECH",service:"Normal delivery"}),
    });
    assert.equal(freeAsPaid.status,400);
    const response = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"0",provider:"ARFTECH",service:"Free shipping"}),
    });
    assert.equal(response.status,200);
  });
  assert.equal(sent.amountKobo,0);
});


test("existing Store payment recovery is super-admin-only and sends only fixed references to the verified platform endpoint", async () => {
  let calledUrl = "";
  let sent: Record<string, unknown> = {};
  let sentHeaders: Headers | undefined;
  const secret = "q".repeat(48);
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: secret,
    fetcher: async (input, init) => {
      calledUrl = String(input);
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sentHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({results:[
        {reference_suffix:"f322b15b",status:"paid"},
        {reference_suffix:"7f8e9052",status:"paid"},
      ]}), {status:200});
    },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/payments/reconcile-existing", {
      method:"POST",headers:{"content-type":"application/json"},body:"{}",
    });
    assert.equal(response.status,200);
    const payload = await response.json() as {results:Array<{status:string}>};
    assert.deepEqual(payload.results.map(row=>row.status),["paid","paid"]);
  }, ["super_admin"]);
  assert.equal(calledUrl,"https://api.arftech.com.ng/api/internal/store/payments/reconcile");
  assert.deepEqual(sent,{references:[
    "arfstore_f30c284e818e44868cfc3c90f322b15b",
    "arfstore_7b351cc7492949c98f09b2687f8e9052",
  ]});
  assert.equal(sentHeaders?.get("x-arftech-store-operations-secret"),secret);
  assert.equal(sentHeaders?.get("x-arftech-store-operator"),"staff-e2e");
});

test("existing paid payments recover expired stock reservations through the platform stock endpoint", async () => {
  const calls: Array<{url:string; body:unknown}> = [];
  const secret = "x".repeat(48);
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: secret,
    fetcher: async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({url,body});
      if (url.endsWith("/api/internal/store/payments/reconcile")) {
        return new Response(JSON.stringify({results:[
          {reference_suffix:"f322b15b",status:"error",error:"paid_order_requires_stock_reconciliation"},
          {reference_suffix:"7f8e9052",status:"error",error:"paid_order_requires_stock_reconciliation"},
        ]}), {status:200});
      }
      return new Response(JSON.stringify({status:"committed"}), {status:200});
    },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/payments/reconcile-existing", {
      method:"POST",headers:{"content-type":"application/json"},body:"{}",
    });
    assert.equal(response.status,200);
    const payload = await response.json() as {results:Array<{status:string;stock?:string}>};
    assert.deepEqual(payload.results.map(row=>row.stock),["committed","committed"]);
  }, ["super_admin"]);
  assert.equal(calls.length,3);
  assert.equal(calls[1]!.url,"https://api.arftech.com.ng/api/internal/store/orders/67320431-3b9d-4dc4-bedf-d5aeb2df8dc4/reconcile-stock");
  assert.deepEqual(calls[1]!.body,{orderId:"67320431-3b9d-4dc4-bedf-d5aeb2df8dc4"});
  assert.equal(calls[2]!.url,"https://api.arftech.com.ng/api/internal/store/orders/260c8aa5-1717-4592-a6b7-198d938dda4d/reconcile-stock");
  assert.deepEqual(calls[2]!.body,{orderId:"260c8aa5-1717-4592-a6b7-198d938dda4d"});
});

test("ordinary staff cannot trigger existing Store payment recovery", async () => {
  let providerCalls = 0;
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl: "https://api.arftech.com.ng",
    operationsSecret: "w".repeat(48),
    fetcher: async () => { providerCalls += 1; return new Response("{}",{status:200}); },
  });
  await withServer(router, async base => {
    const response = await fetch(base + "/api/store-fulfilment/payments/reconcile-existing", {
      method:"POST",headers:{"content-type":"application/json"},body:"{}",
    });
    assert.equal(response.status,403);
  }, ["staff"]);
  assert.equal(providerCalls,0);
});


test("staff dispatch confirmation validates verified batch and calls protected platform endpoint", async () => {
  const batchId = "22222222-2222-4222-8222-222222222222";
  const itemId = "33333333-3333-4333-8333-333333333333";
  const productId = "44444444-4444-4444-8444-444444444444";
  const locationId = "55555555-5555-4555-8555-555555555555";
  const platformDispatchId = "66666666-6666-4666-8666-666666666666";
  let calledUrl = "";
  let sentBody: Record<string, unknown> = {};
  let sentHeaders: Headers | undefined;
  const database = {
    query: async <Row = Record<string, unknown>>() => ({ rows: [] as Row[] }),
    transaction: async <T>(work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> }) => Promise<T>) =>
      work({ query: async (sql: string) => {
        if (sql.includes("FROM public.catalogue_product_inventory_batch_dispatches") && sql.includes("WHERE order_id")) return { rows: [] };
        if (sql.includes("FROM public.catalogue_product_inventory_batches b")) return { rows: [{
          id:batchId,product_id:productId,location_id:locationId,lot_number:"LOT-2026-01",
          supplier_name:"Verified supplier",supplier_reference:"SUP-REF-1",
          manufactured_on:"2026-01-01",expires_on:"2027-01-01",received_quantity:10,
          status:"verified",is_expired:false,product_name:"Sample product",
          state:"FCT",city:"Abuja",stock_location:"Zuba",dispatch_point:"Zuba dispatch",
        }] };
        if (sql.includes("SUM(a.quantity)")) return { rows: [{ allocated_quantity:0 }] };
        if (sql.includes("INSERT INTO public.catalogue_product_inventory_batch_dispatches")) return { rows: [{ id:"77777777-7777-4777-8777-777777777777" }] };
        if (sql.includes("UPDATE public.catalogue_product_inventory_batch_dispatches")) return { rows: [{ id:"77777777-7777-4777-8777-777777777777" }] };
        return { rows: [] };
      } }),
  } as never;
  const router = createStoreFulfilmentRouter({
    platformApiBaseUrl:"https://api.arftech.com.ng",operationsSecret:"d".repeat(48),database,
    fetcher:async (input,init) => {
      calledUrl=String(input);sentBody=JSON.parse(String(init?.body)) as Record<string,unknown>;
      sentHeaders=new Headers(init?.headers);
      return new Response(JSON.stringify({dispatch:{id:platformDispatchId},duplicate:false}),{status:201});
    },
  });
  await withServer(router,async base=>{
    const response=await fetch(base+"/api/store-fulfilment/orders/"+orderId+"/dispatch",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({idempotencyKey:"dispatch-order-000001",reason:"Verified packed order and dispatch confirmation",allocations:[{orderItemId:itemId,batchId,quantity:2}]}),
    });
    assert.equal(response.status,201);
    const data=await response.json() as {dispatched:boolean;platformDispatchId:string};
    assert.equal(data.dispatched,true);
    assert.equal(data.platformDispatchId,platformDispatchId);
  },["staff"]);
  assert.equal(calledUrl,"https://api.arftech.com.ng/api/internal/store/orders/"+orderId+"/dispatch-confirmation");
  assert.equal(sentHeaders?.get("x-arftech-store-operations-secret"),"d".repeat(48));
  assert.equal(sentHeaders?.get("x-arftech-store-operations-actor"),"staff-e2e");
  const sentAllocations=sentBody.allocations as Array<Record<string,unknown>>;
  assert.equal(sentAllocations[0]?.productId,productId);
  assert.equal(sentAllocations[0]?.locationId,locationId);
  assert.equal(sentAllocations[0]?.lotNumber,"LOT-2026-01");
  assert.equal(sentAllocations[0]?.quantity,2);
});

test("staff dispatch confirmation rejects unverified batches without contacting the platform", async () => {
  const batchId = "22222222-2222-4222-8222-222222222222";
  const itemId = "33333333-3333-4333-8333-333333333333";
  const productId = "44444444-4444-4444-8444-444444444444";
  const locationId = "55555555-5555-4555-8555-555555555555";
  let upstreamCalled=false;
  const database = {
    query: async <Row = Record<string, unknown>>() => ({ rows: [] as Row[] }),
    transaction: async <T>(work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> }) => Promise<T>) =>
      work({ query: async (sql: string) => {
        if (sql.includes("FROM public.catalogue_product_inventory_batch_dispatches") && sql.includes("WHERE order_id")) return { rows: [] };
        if (sql.includes("FROM public.catalogue_product_inventory_batches b")) return { rows: [{
          id:batchId,product_id:productId,location_id:locationId,lot_number:"LOT-PENDING",
          supplier_name:null,supplier_reference:null,manufactured_on:null,expires_on:null,
          received_quantity:10,status:"pending_verification",is_expired:false,product_name:"Sample",
          state:"FCT",city:"Abuja",stock_location:"Zuba",dispatch_point:"Zuba",
        }] };
        return { rows: [] };
      } }),
  } as never;
  const router=createStoreFulfilmentRouter({
    platformApiBaseUrl:"https://api.arftech.com.ng",operationsSecret:"d".repeat(48),database,
    fetcher:async()=>{upstreamCalled=true;return new Response("{}",{status:200});},
  });
  await withServer(router,async base=>{
    const response=await fetch(base+"/api/store-fulfilment/orders/"+orderId+"/dispatch",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({idempotencyKey:"dispatch-order-000002",reason:"Attempted dispatch with pending batch",allocations:[{orderItemId:itemId,batchId,quantity:2}]}),
    });
    assert.equal(response.status,409);
    const data=await response.json() as {error:string};
    assert.equal(data.error,"inventory_batch_not_verified_or_expired");
  },["staff"]);
  assert.equal(upstreamCalled,false);
});
