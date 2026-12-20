import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { AuditSink } from "../security/audit.js";
import { requireAnyRole } from "../security/authorization.js";

export function createCustomerPolicyAdministrationRouter(options: {
  platformApiBaseUrl?: string; serviceSecret?: string; auditSink?: AuditSink; fetcher?: typeof fetch;
}) {
  const router=Router(), access=requireAnyRole("super_admin","executive");
  async function upstream(init: RequestInit) {
    const base=options.platformApiBaseUrl?.trim(), secret=options.serviceSecret;
    if(!base||!secret||secret.length<32||!options.fetcher||!options.auditSink) throw new Error("policy_admin_not_configured");
    return options.fetcher(new URL("/api/internal/admin/customer-policies",base),{...init,cache:"no-store",headers:{
      Accept:"application/json","x-arftech-customer-admin-secret":secret,...(init.headers??{})
    }});
  }
  router.get("/",access,async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    try {
      const response=await upstream({method:"GET"});
      if(!response.ok){res.status(502).json({error:"policy_directory_unavailable"});return;}
      const payload=await response.json() as {versions?:unknown[]};
      if(!Array.isArray(payload.versions)){res.status(502).json({error:"policy_directory_unavailable"});return;}
      await options.auditSink!({id:randomUUID(),actorSubject:req.principal?.subject??null,organisationId:req.principal?.organisationId,
        action:"READ_CUSTOMER_POLICIES",resourceType:"customer_policies",outcome:"success",requestId:req.auditRequestId??randomUUID(),
        ipAddress:req.ip??null,userAgent:req.get("user-agent")?.slice(0,256)??null,occurredAt:new Date().toISOString(),metadata:{count:payload.versions.length}});
      res.status(200).json(payload);
    } catch {res.status(503).json({error:"policy_directory_unavailable"});}
  });
  router.post("/",access,async(req,res)=>{
    const body=req.body;
    if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"invalid_policy_admin_request"});return;}
    try {
      const response=await upstream({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,actor:req.principal!.subject})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok){res.status(response.status===400||response.status===409?response.status:502).json(payload);return;}
      await options.auditSink!({id:randomUUID(),actorSubject:req.principal?.subject??null,organisationId:req.principal?.organisationId,
        action:"CUSTOMER_POLICY_"+String(body.action||"UNKNOWN"),resourceType:"customer_policy",outcome:"success",
        requestId:req.auditRequestId??randomUUID(),ipAddress:req.ip??null,userAgent:req.get("user-agent")?.slice(0,256)??null,
        occurredAt:new Date().toISOString(),metadata:{policyKey:body.policyKey??null,policyVersionId:body.policyVersionId??null,reason:body.reason}});
      res.status(200).json(payload);
    } catch {res.status(503).json({error:"policy_action_unavailable"});}
  });
  return router;
}
