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
    const valid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express"}),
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
      body:JSON.stringify({dispatchState:"Katsina",destinationState:"Kano",amountNaira:"3250",etaLabel:"2-3 business days",etaEvidence:"verified carrier route ref"}),
    });
    assert.equal(saved.status,200);
    const payload = await saved.json() as {rate:{amount_kobo:number}};
    assert.equal(payload.rate.amount_kobo,325000);
  }, ["super_admin"]);
  assert.match(calls[0]!.sql,/SELECT id, dispatch_state/);
  assert.match(calls[1]!.sql,/ON CONFLICT/);
  assert.equal(calls[1]!.values[0],"KATSINA");
  assert.equal(calls[1]!.values[1],"KANO");
  assert.equal(calls[1]!.values[2],325000);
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
  assert.deepEqual(calls[2]!.values,["AGR-NORTH-01","CUSTOMER-ACME","KADUNA","KANO","normal",10]);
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
    const valid = await fetch(base + "/api/store-fulfilment/orders/" + orderId + "/delivery-quote", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({checkoutType:"customer",amountNaira:"25",provider:"Courier",service:"Express"}),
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
      body:JSON.stringify({dispatchState:"Katsina",destinationState:"Kano",amountNaira:"3250",etaLabel:"2-3 business days",etaEvidence:"verified carrier route ref"}),
    });
    assert.equal(saved.status,200);
    const payload = await saved.json() as {rate:{amount_kobo:number}};
    assert.equal(payload.rate.amount_kobo,325000);
  }, ["super_admin"]);
  assert.match(calls[0]!.sql,/SELECT id, dispatch_state/);
  assert.match(calls[1]!.sql,/ON CONFLICT/);
  assert.equal(calls[1]!.values[0],"KATSINA");
  assert.equal(calls[1]!.values[1],"KANO");
  assert.equal(calls[1]!.values[2],325000);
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
  assert.deepEqual(calls[2]!.values,["AGR-NORTH-01","CUSTOMER-ACME","KADUNA","KANO","normal",10]);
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
