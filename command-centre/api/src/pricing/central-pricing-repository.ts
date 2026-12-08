import { randomUUID } from "node:crypto";
import type { ApprovalDatabase, ApprovalTransaction } from "../approvals/postgres-approval-repository.js";
import { calculateCustomerPrice, type PricingMarkupRule } from "./markup-engine.js";

export type CentralPricingCategory = "airtime" | "data" | "digital_service" | "identity" | "store_product" | "wallet_funding";
export interface PricingProposalInput {
  itemKey: string;
  category: CentralPricingCategory;
  supplierCostKobo: number | null;
  rule: PricingMarkupRule;
}

const AIRTIME_NETWORK_CODES = new Set(["100","101","102","103"]);
const DATA_NETWORK_CODES = new Set(["MTN-DATA","AIRTEL-DATA","GLO-DATA","ETISALAT-DATA"]);

function validateCanonicalItemKey(itemKey: string, category: CentralPricingCategory): void {
  if (!/^[A-Z0-9][A-Z0-9_.:-]{1,119}$/.test(itemKey)) throw new Error("invalid_pricing_item_key");
  if (category === "airtime") {
    const match = /^AIRTIME:([0-9]{3}):([1-9][0-9]{1,3})$/.exec(itemKey);
    const amount = match ? Number(match[2]) : 0;
    if (!match || !AIRTIME_NETWORK_CODES.has(match[1]!) || !Number.isInteger(amount) || amount < 50 || amount > 5000) {
      throw new Error("invalid_airtime_pricing_item_key");
    }
    return;
  }
  if (category === "data") {
    const match = /^DATA:([A-Z0-9-]+):([A-Z0-9_.-]{1,100})$/.exec(itemKey);
    if (!match || !DATA_NETWORK_CODES.has(match[1]!)) throw new Error("invalid_data_pricing_item_key");
    return;
  }
  if (category === "identity" && !["BVN_VERIFICATION","NIN_VERIFICATION"].includes(itemKey)) {
    throw new Error("invalid_identity_pricing_item_key");
  }
}
interface ActorRow { id: string }
interface ProposalRow {
  id: string; item_key: string; service_category: CentralPricingCategory;
  supplier_cost_kobo: string | null; markup_method: "percentage" | "fixed";
  markup_value: string; customer_price_kobo: string | null; status: "pending" | "approved" | "rejected" | "superseded";
  proposed_by: string; decided_by: string | null; created_at: Date | string;
}
export class CentralPricingRepository {
  constructor(private readonly db: ApprovalDatabase, private readonly uuid: () => string = randomUUID) {}

  private async requireRole(tx: ApprovalTransaction, subject: string, required: "pricing_editor" | "pricing_approver" | "any_pricing"): Promise<string> {
    const roles = required === "any_pricing"
      ? ["super_admin", "pricing_editor", "pricing_approver"]
      : required === "pricing_editor" ? ["super_admin", "pricing_editor"] : ["super_admin", "pricing_approver"];
    const actor = await tx.query<ActorRow>(
      `SELECT u.id FROM platform_users u
       JOIN organisation_memberships m ON m.user_id=u.id AND m.membership_status='active'
       JOIN user_roles r ON r.user_id=u.id AND r.role=ANY($2::text[]) AND r.division_id IS NULL
       WHERE u.identity_subject=$1 AND u.is_active=true
         AND (SELECT count(*) FROM organisation_memberships active_m
              WHERE active_m.user_id=u.id AND active_m.membership_status='active')=1
       LIMIT 1 FOR SHARE OF u`, [subject, roles],
    );
    const id = actor.rows[0]?.id;
    if (!id) throw new Error(required === "pricing_editor" ? "central_pricing_editor_required" : required === "pricing_approver" ? "central_pricing_approver_required" : "central_pricing_access_required");
    return id;
  }

  async list(subject: string) {
    // Supplier cost and markup are privileged commercial data; this repository
    // is only called from the authenticated Super Admin router.
    await this.requireRole(this.db, subject, "any_pricing");
    const result = await this.db.query(
      `SELECT item_key,service_category,currency,supplier_cost_kobo,markup_method,markup_value,
              customer_price_kobo,status,version,updated_by,approved_by,updated_at,approved_at
       FROM central_pricing_items ORDER BY service_category,item_key`,
    );
    return result.rows;
  }

  async listProposals(subject: string) {
    await this.requireRole(this.db, subject, "any_pricing");
    const result = await this.db.query<ProposalRow>(
      `SELECT id,item_key,service_category,supplier_cost_kobo,markup_method,markup_value,
              customer_price_kobo,status,proposed_by,decided_by,created_at
       FROM central_pricing_proposals
       ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END,created_at DESC
       LIMIT 250`,
    );
    return result.rows.map(row => this.map(row));
  }

  async propose(subject: string, input: PricingProposalInput) {
    validateCanonicalItemKey(input.itemKey,input.category);
    if (input.supplierCostKobo !== null && (!Number.isSafeInteger(input.supplierCostKobo) || input.supplierCostKobo < 0)) {
      throw new Error("invalid_supplier_cost_kobo");
    }
    const calculated = input.supplierCostKobo === null ? null : calculateCustomerPrice(input.supplierCostKobo, input.rule);
    const method = input.rule.method;
    const value = method === "percentage" ? input.rule.percentageBps : input.rule.fixedMarkupKobo;
    return this.db.transaction(async tx => {
      const actorId = await this.requireRole(tx, subject, "pricing_editor");
      const inserted = await tx.query<ProposalRow>(
        `INSERT INTO central_pricing_proposals
          (id,item_key,service_category,supplier_cost_kobo,markup_method,markup_value,customer_price_kobo,status,proposed_by)
         VALUES ($1::uuid,$2,$3,$4,$5,$6,$7,'pending',$8)
         RETURNING *`,
        [this.uuid(),input.itemKey,input.category,input.supplierCostKobo,method,value,calculated?.customerPriceKobo ?? null,subject],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("central_pricing_proposal_failed");
      await tx.query(
        `INSERT INTO central_pricing_audit_events (id,item_key,proposal_id,actor_subject,action,new_values)
         VALUES ($1::uuid,$2,$3::uuid,$4,'proposed',$5::jsonb)`,
        [this.uuid(),input.itemKey,row.id,subject,JSON.stringify({category:input.category,markupMethod:method,markupValue:value,supplierCostKobo:input.supplierCostKobo,customerPriceKobo:calculated?.customerPriceKobo ?? null})],
      );
      return this.map(row);
    });
  }

  async decide(subject: string, proposalId: string, decision: "approved" | "rejected", note: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(proposalId)) throw new Error("invalid_pricing_proposal_id");
    return this.db.transaction(async tx => {
      await this.requireRole(tx, subject, "pricing_approver");
      const found = await tx.query<ProposalRow>(
        "SELECT * FROM central_pricing_proposals WHERE id=$1::uuid FOR UPDATE", [proposalId],
      );
      const proposal = found.rows[0];
      if (!proposal) throw new Error("pricing_proposal_not_found");
      if (proposal.status !== "pending") throw new Error("pricing_proposal_not_pending");
      if (proposal.proposed_by === subject) throw new Error("pricing_independent_approver_required");
      if (decision === "approved") {
        if (proposal.supplier_cost_kobo === null || proposal.customer_price_kobo === null) {
          throw new Error("supplier_cost_required_before_activation");
        }
        const existing = await tx.query<{ version: number }>(
          "SELECT version FROM central_pricing_items WHERE item_key=$1 FOR UPDATE", [proposal.item_key],
        );
        const version = (existing.rows[0]?.version ?? 0) + 1;
        await tx.query(
          `INSERT INTO central_pricing_items
            (item_key,service_category,supplier_cost_kobo,markup_method,markup_value,customer_price_kobo,status,version,updated_by,approved_by,approved_at)
           VALUES ($1,$2,$3,$4,$5,$6,'active',$7,$8,$9,now())
           ON CONFLICT (item_key) DO UPDATE SET service_category=EXCLUDED.service_category,
             supplier_cost_kobo=EXCLUDED.supplier_cost_kobo,markup_method=EXCLUDED.markup_method,
             markup_value=EXCLUDED.markup_value,customer_price_kobo=EXCLUDED.customer_price_kobo,
             status='active',version=EXCLUDED.version,updated_by=EXCLUDED.updated_by,
             approved_by=EXCLUDED.approved_by,updated_at=now(),approved_at=now()`,
          [proposal.item_key,proposal.service_category,proposal.supplier_cost_kobo,proposal.markup_method,
            proposal.markup_value,proposal.customer_price_kobo,version,proposal.proposed_by,subject],
        );
        const approvedVersionId = this.uuid();
        await tx.query(
          `INSERT INTO central_pricing_price_versions
            (id,item_key,version,service_category,supplier_cost_kobo,markup_method,markup_value,
             customer_price_kobo,approved_by,approved_at)
           VALUES ($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,now())`,
          [approvedVersionId,proposal.item_key,version,proposal.service_category,proposal.supplier_cost_kobo,
            proposal.markup_method,proposal.markup_value,proposal.customer_price_kobo,subject],
        );
        await tx.query(
          "UPDATE central_pricing_proposals SET status='approved',decided_by=$2,decided_at=now() WHERE id=$1::uuid",
          [proposalId,subject],
        );
      } else {
        await tx.query(
          "UPDATE central_pricing_proposals SET status='rejected',decided_by=$2,decided_at=now() WHERE id=$1::uuid",
          [proposalId,subject],
        );
      }
      await tx.query(
        `INSERT INTO central_pricing_audit_events (id,item_key,proposal_id,actor_subject,action,old_values,new_values)
         VALUES ($1::uuid,$2,$3::uuid,$4,$5,'{}'::jsonb,$6::jsonb)`,
        [this.uuid(),proposal.item_key,proposalId,subject,decision,JSON.stringify({note:note.slice(0,1000)})],
      );
      return { proposalId, status: decision };
    });
  }

  private map(row: ProposalRow) {
    return {
      id: row.id, itemKey: row.item_key, category: row.service_category,
      supplierCostKobo: row.supplier_cost_kobo === null ? null : Number(row.supplier_cost_kobo),
      markupMethod: row.markup_method, markupValue: Number(row.markup_value),
      customerPriceKobo: row.customer_price_kobo === null ? null : Number(row.customer_price_kobo),
      status: row.status, proposedBy: row.proposed_by, decidedBy: row.decided_by,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}
