import { z } from "zod";

export const MoneyAmountSchema = z.string().regex(/^(0|[1-9]\d{0,11})\.\d{2}$/, "Use a decimal amount with exactly two places");
export const CurrencySchema = z.string().regex(/^[A-Z]{3}$/);
export const SupplierSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(2).max(160),
  email: z.string().email().nullable(),
  phone: z.string().max(40).nullable(),
  status: z.enum(["active", "inactive"]),
  createdAt: z.string().datetime(),
});
export const CreateSupplierSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().email().nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
});
export const PurchaseRequisitionSchema = z.object({
  id: z.string().uuid(),
  referenceCode: z.string().min(3).max(40),
  divisionId: z.string().min(2).max(100),
  supplierId: z.string().uuid().nullable(),
  title: z.string().min(3).max(200),
  justification: z.string().min(10).max(3000),
  amount: MoneyAmountSchema,
  currency: CurrencySchema,
  status: z.enum(["draft", "submitted", "approved", "rejected", "cancelled"]),
  requestedByUserId: z.string().uuid(),
  approvalId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
});
export const CreatePurchaseRequisitionSchema = z.object({
  referenceCode: z.string().trim().min(3).max(40).regex(/^[A-Z0-9-]+$/),
  divisionId: z.string().min(2).max(100),
  supplierId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(3).max(200),
  justification: z.string().trim().min(10).max(3000),
  amount: MoneyAmountSchema.refine((value) => value !== "0.00", "Amount must be greater than zero"),
  currency: CurrencySchema.default("NGN"),
});
export const CreateBudgetSchema = z.object({
  divisionId: z.string().min(2).max(100),
  fiscalYear: z.number().int().min(2020).max(2100),
  currency: CurrencySchema,
  allocatedAmount: MoneyAmountSchema.refine((value) => value !== "0.00", "Allocation must be greater than zero"),
});
export const BudgetSchema = z.object({
  id: z.string().uuid(),
  divisionId: z.string().min(2).max(100),
  fiscalYear: z.number().int().min(2020).max(2100),
  currency: CurrencySchema,
  allocatedAmount: MoneyAmountSchema,
  committedAmount: MoneyAmountSchema,
  spentAmount: MoneyAmountSchema,
});
export const FinanceSummarySchema = z.object({
  currency: CurrencySchema,
  pendingRequisitions: z.number().int().nonnegative(),
  approvedCommitments: MoneyAmountSchema,
  recordedSpend: MoneyAmountSchema,
});
export const SupplierListSchema = z.array(SupplierSchema).max(500);
export const RequisitionListSchema = z.array(PurchaseRequisitionSchema).max(200);
export const BudgetListSchema = z.array(BudgetSchema).max(100);

export interface FinanceScope {
  organisationId: string;
  actorSubject: string;
  roles: readonly string[];
  divisionIds: readonly string[];
  organisationWide: boolean;
}
export interface FinanceRepository {
  listSuppliers(scope: FinanceScope): Promise<unknown>;
  createSupplier(scope: FinanceScope, input: z.infer<typeof CreateSupplierSchema>): Promise<unknown>;
  listRequisitions(scope: FinanceScope, filters: { status?: z.infer<typeof PurchaseRequisitionSchema>["status"]; divisionId?: string }): Promise<unknown>;
  createRequisition(scope: FinanceScope, input: z.infer<typeof CreatePurchaseRequisitionSchema>): Promise<unknown>;
  createBudget(scope: FinanceScope, input: z.infer<typeof CreateBudgetSchema>): Promise<unknown>;
  listBudgets(scope: FinanceScope, filters: { fiscalYear?: number }): Promise<unknown>;
  getSummary(scope: FinanceScope, currency: string): Promise<unknown>;
}
