export type PricingMarkupRule =
  | { method: "percentage"; percentageBps: number }
  | { method: "fixed"; fixedMarkupKobo: number };

export interface CalculatedCustomerPrice {
  supplierCostKobo: number;
  markupKobo: number;
  customerPriceKobo: number;
  method: PricingMarkupRule["method"];
}

/**
 * Calculate customer prices using integer kobo only.
 * Percentage is stored in basis points: 100 bps = 1%.
 * Percentage markup rounds to the nearest kobo, with half-kobo values rounded up.
 */
export function calculateCustomerPrice(
  supplierCostKobo: number,
  rule: PricingMarkupRule,
): CalculatedCustomerPrice {
  if (!Number.isSafeInteger(supplierCostKobo) || supplierCostKobo < 0) {
    throw new Error("invalid_supplier_cost_kobo");
  }

  let markupKobo: number;
  if (rule.method === "percentage") {
    if (!Number.isSafeInteger(rule.percentageBps) || rule.percentageBps < 0 || rule.percentageBps > 1_000_000) {
      throw new Error("invalid_percentage_markup");
    }
    const numerator = BigInt(supplierCostKobo) * BigInt(rule.percentageBps);
    markupKobo = Number((numerator + 5_000n) / 10_000n);
  } else {
    if (!Number.isSafeInteger(rule.fixedMarkupKobo) || rule.fixedMarkupKobo < 0) {
      throw new Error("invalid_fixed_markup");
    }
    markupKobo = rule.fixedMarkupKobo;
  }

  const customerPriceKobo = supplierCostKobo + markupKobo;
  if (!Number.isSafeInteger(customerPriceKobo) || customerPriceKobo > 100_000_000) {
    throw new Error("customer_price_out_of_range");
  }

  return {
    supplierCostKobo,
    markupKobo,
    customerPriceKobo,
    method: rule.method,
  };
}
