import type { SafetyCheckResult } from "@/server/contracts/safety";

export const HIGH_VALUE_THRESHOLD = 2000;

export interface PricedLineItem {
  price: number;
  quantity: number;
}

export interface BudgetCheckInput {
  total: number;
  maxTotal?: number | null;
  defaultBudget?: number | null;
  acknowledgeOverBudget?: boolean;
  acknowledgeHighValue?: boolean;
}

export function calculateTotal(items: readonly PricedLineItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

export function checkMoneyRules(input: BudgetCheckInput): {
  ok: boolean;
  blocking: SafetyCheckResult | null;
  checks: {
    maxTotal: SafetyCheckResult;
    highValue: SafetyCheckResult;
    defaultBudget: SafetyCheckResult;
  };
} {
  const maxTotalResult: SafetyCheckResult =
    input.maxTotal != null && input.total > input.maxTotal
      ? {
          ok: false,
          code: "OVER_MAX_TOTAL",
          message: `Order total ₹${input.total} exceeds the hard limit of ₹${input.maxTotal}.`,
        }
      : {
          ok: true,
          code: "OK",
          message:
            input.maxTotal != null
              ? `Order total ₹${input.total} is within max_total ₹${input.maxTotal}.`
              : "No max_total limit set.",
        };

  const highValueResult: SafetyCheckResult =
    input.total > HIGH_VALUE_THRESHOLD && !input.acknowledgeHighValue
      ? {
          ok: false,
          code: "NEEDS_ACK_HIGH_VALUE",
          message: `Order total ₹${input.total} is above ₹${HIGH_VALUE_THRESHOLD}. Set acknowledge_high_value = true to confirm.`,
        }
      : {
          ok: true,
          code: "OK",
          message:
            input.total > HIGH_VALUE_THRESHOLD
              ? `High-value order ₹${input.total} acknowledged.`
              : `Order total ₹${input.total} is at or below ₹${HIGH_VALUE_THRESHOLD}.`,
        };

  const defaultBudgetResult: SafetyCheckResult =
    input.defaultBudget != null && input.total > input.defaultBudget && !input.acknowledgeOverBudget
      ? {
          ok: false,
          code: "NEEDS_ACK_OVER_BUDGET",
          message: `Order total ₹${input.total} exceeds your profile budget of ₹${input.defaultBudget}. Set acknowledge_over_budget = true to confirm.`,
        }
      : {
          ok: true,
          code: "OK",
          message:
            input.defaultBudget != null
              ? `Budget check passed (₹${input.total} vs ₹${input.defaultBudget}).`
              : "No profile budget set.",
        };

  // Priority: hard limit first, then high-value (>2000), then profile soft budget
  const blocking =
    (!maxTotalResult.ok ? maxTotalResult : null) ??
    (!highValueResult.ok ? highValueResult : null) ??
    (!defaultBudgetResult.ok ? defaultBudgetResult : null);

  return {
    ok: blocking === null,
    blocking,
    checks: {
      maxTotal: maxTotalResult,
      highValue: highValueResult,
      defaultBudget: defaultBudgetResult,
    },
  };
}
