import type { Transaction } from "#shared/schemas/transaction";
import { allocation, plannedAmounts, type PlanMode } from "#shared/utils/plan";
import type { IncomeCategory, SplitRule } from "~/composables/useCategories";
import { categoryHex } from "./colors";

// The overview's arithmetic, kept out of the components so it can be
// tested on its own. The expense categories plan shares of the period's
// income or exact amounts, all one way (shared/utils/plan.ts); the budget
// compares that with what was spent.

export type BudgetRow = {
  id: number;
  label: string;
  color: string;
  planned: number;
  spent: number;
};

export type IncomeRow = {
  id: number;
  label: string;
  color: string;
  amount: number;
};

const cents = (n: number) => Math.round(n * 100) / 100;

function sumByCategory(transactions: Transaction[], type: Transaction["type"]) {
  const sums = new Map<number, number>();
  for (const tx of transactions) {
    if (tx.type === type) sums.set(tx.category.id, (sums.get(tx.category.id) ?? 0) + tx.amount);
  }
  return sums;
}

/** Each expense category, in the user's order: what it plans out of `income`, and what was spent. */
// `months`: how many months the period covers — by amounts, each category
// plans its amount once per month of it.
export function budgetRows(categories: SplitRule[], transactions: Transaction[], income: number, mode: PlanMode = "percent", months = 1): BudgetRow[] {
  const spent = sumByCategory(transactions, "expense");
  const planned = plannedAmounts(categories, income, mode, months);
  return categories.map((c, i) => ({
    id: c.id,
    label: c.label,
    color: categoryHex(c.color),
    planned: planned[i]!,
    spent: cents(spent.get(c.id) ?? 0),
  }));
}

/** Each income category with what came in through it. */
export function incomeRows(categories: IncomeCategory[], transactions: Transaction[]): IncomeRow[] {
  const received = sumByCategory(transactions, "income");
  return categories.map(c => ({
    id: c.id,
    label: c.label,
    color: categoryHex(c.color),
    amount: cents(received.get(c.id) ?? 0),
  }));
}

/** The part of the income no expense category plans for, when there is one. */
// By shares, "Other" takes whatever the rest leave, so nothing is; by
// amounts, what they leave of the income is.
export function unallocated(categories: SplitRule[], income: number, mode: PlanMode = "percent", months = 1): { percent: number; amount: number } | null {
  if (mode === "percent" || income <= 0) return null;
  const plan = allocation(categories, income, mode, months);
  if (plan.unallocated <= 0) return null;
  return { percent: Math.round((plan.unallocated / income) * 1000) / 10, amount: plan.unallocated };
}
