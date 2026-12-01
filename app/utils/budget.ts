import type { Transaction } from "#shared/schemas/transaction";
import { allocation, plannedAmount } from "#shared/utils/plan";
import type { IncomeCategory, SplitRule } from "~/composables/useCategories";
import { categoryHex } from "./colors";

// The overview's arithmetic, kept out of the components so it can be
// tested on its own. Every expense category plans a share of the
// period's income or an exact amount (shared/utils/plan.ts); the budget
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
export function budgetRows(categories: SplitRule[], transactions: Transaction[], income: number): BudgetRow[] {
  const spent = sumByCategory(transactions, "expense");
  return categories.map(c => ({
    id: c.id,
    label: c.label,
    color: categoryHex(c.color),
    planned: plannedAmount(c, income),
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
export function unallocated(categories: SplitRule[], income: number): { percent: number; amount: number } | null {
  const plan = allocation(categories, income);
  if (income > 0) {
    if (plan.unallocated <= 0) return null;
    return { percent: Math.round((plan.unallocated / income) * 1000) / 10, amount: plan.unallocated };
  }
  // No income yet: the shares still say how much of it is spoken for, but
  // an exact amount has nothing to be a share of, so then nothing is said.
  const percent = 100 - plan.sharePercent;
  return percent > 0 && plan.fixed === 0 ? { percent, amount: 0 } : null;
}
