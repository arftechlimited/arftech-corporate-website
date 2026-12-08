import { Router } from "express";
import { z } from "zod";
import type { RequestHandler } from "express";
import { requireAnyRole } from "../security/authorization.js";
import type { CentralPricingRepository, CentralPricingCategory } from "./central-pricing-repository.js";

const ItemKey = z.string().regex(/^[A-Z0-9][A-Z0-9_.:-]{1,119}$/);
const Category = z.enum(["airtime","data","digital_service","identity","store_product","wallet_funding"]);
const Rule = z.discriminatedUnion("method", [
  z.object({method:z.literal("percentage"),percentageBps:z.number().int().min(0).max(1_000_000)}),
  z.object({method:z.literal("fixed"),fixedMarkupKobo:z.number().int().min(0).max(100_000_000)}),
]);
const Proposal = z.object({
  itemKey: ItemKey, category: Category,
  supplierCostKobo: z.number().int().min(0).max(100_000_000).nullable(),
  rule: Rule,
});
const Decision = z.object({decision:z.enum(["approved","rejected"]),note:z.string().trim().min(3).max(1000)});

export function createCentralPricingRouter(repository?: CentralPricingRepository): RequestHandler {
  const router = Router();
  if (!repository) {
    router.use((_req,res)=>res.status(503).json({error:"central_pricing_unavailable"}));
    return router;
  }
  router.get("/items", requireAnyRole("super_admin","pricing_editor","pricing_approver"), async (req,res) => {
    try {
      const items=await repository.list(req.principal!.subject);
      res.setHeader("Cache-Control","no-store");
      res.json({items});
    } catch (error) {
      const message=error instanceof Error?error.message:"central_pricing_failed";
      res.status(message.includes("central_pricing_")?403:500).json({error:message});
    }
  });
  router.get("/proposals", requireAnyRole("super_admin","pricing_editor","pricing_approver"), async (req,res) => {
    try {
      const proposals = await repository.listProposals(req.principal!.subject);
      res.setHeader("Cache-Control","no-store");
      res.json({proposals});
    } catch (error) {
      const message=error instanceof Error?error.message:"central_pricing_failed";
      res.status(message.includes("central_pricing_")?403:500).json({error:message});
    }
  });
  router.post("/proposals", requireAnyRole("super_admin","pricing_editor"), async (req,res) => {
    const parsed=Proposal.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_pricing_proposal",issues:parsed.error.issues.map(issue=>({path:issue.path,message:issue.message}))});return;}
    try {
      const proposal=await repository.propose(req.principal!.subject,{...parsed.data,category:parsed.data.category as CentralPricingCategory});
      res.status(201).setHeader("Cache-Control","no-store").json({proposal});
    } catch(error) {
      const message=error instanceof Error?error.message:"central_pricing_failed";
      const status=message.includes("invalid_")?400:message.includes("duplicate")||message.includes("unique")?409:message.includes("central_pricing_")?403:500;
      res.status(status).json({error:message});
    }
  });
  router.post("/proposals/:proposalId/decision", requireAnyRole("super_admin","pricing_approver"), async (req,res) => {
    const parsed=Decision.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_pricing_decision"});return;}
    try {
      const proposalId = typeof req.params.proposalId === "string" ? req.params.proposalId : "";
      const result=await repository.decide(req.principal!.subject,proposalId,parsed.data.decision,parsed.data.note);
      res.setHeader("Cache-Control","no-store");
      res.json(result);
    } catch(error) {
      const message=error instanceof Error?error.message:"central_pricing_failed";
      const status=message.includes("not_found")?404:message.includes("not_pending")||message.includes("independent_approver")?409:message.includes("required")?400:message.includes("central_pricing_")?403:500;
      res.status(status).json({error:message});
    }
  });
  return router;
}
