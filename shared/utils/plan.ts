// How the expense categories' plan turns into money for a month — one rule
// for the overview's budget, the plan page and the MCP preview.
//
// A user plans every category the same way (BudgetPlan.mode):
//   - 'percent': each a share of the month's income. "Other" takes what the
//     rest leave of 100%, so a plan by shares always adds up to the income
//     (or says by how much it is over);
//   - 'amount': each an exact amount a month — rent, a loan, a subscription.
//     "Other" too, set like the rest; with none set it takes what the rest
//     leave of the income (never below 0). What the amounts leave of the
//     income is unallocated.
// Never a mix: a share of an income and a sum of amounts do not add up to
// anything a person can check at a glance.

export const PLAN_MODES = ['percent', 'amount'] as const
export type PlanMode = (typeof PLAN_MODES)[number]

export type PlannedCategory = {
  // Decimals arrive as strings from Prisma when they are not converted first.
  percent: number | string
  amount: number | string | null
  is_other?: boolean
}

const cents = (n: number) => Math.round(n * 100) / 100

/** Whether a category has an amount of its own; an emptied field arrives as ''. */
export const hasAmount = (c: PlannedCategory) => c.amount !== null && c.amount !== undefined && c.amount !== ''
const tenths = (n: number) => Math.round(n * 10) / 10

/** The shares of every category but "Other", added up (in percent). */
export function sharePercent(categories: PlannedCategory[]): number {
  return Math.round(categories.filter(c => !c.is_other).reduce((s, c) => s + Number(c.percent), 0) * 100) / 100
}

/** What "Other" gets in a plan by shares: what the rest leave of 100%. */
export function otherPercent(categories: PlannedCategory[]): number {
  return Math.max(0, Math.round((100 - sharePercent(categories)) * 100) / 100)
}

/**
 * What each category plans out of a period with `income`, in the
 * categories' order. A share is of the period's income whatever its length;
 * an amount is a month's, so a period of `months` plans it that many times
 * (a year, twelve). By amounts, an "Other" with no amount of its own takes
 * what the rest leave of the period's income, never below 0.
 */
export function plannedAmounts(categories: PlannedCategory[], income: number, mode: PlanMode, months = 1): number[] {
  if (mode === 'amount') {
    const own = categories.map(c => (hasAmount(c) ? cents(Number(c.amount) * months) : 0))
    const taken = categories.reduce((s, c, i) => (c.is_other && !hasAmount(c) ? s : s + own[i]!), 0)
    return categories.map((c, i) => (c.is_other && !hasAmount(c) ? cents(Math.max(0, income - taken)) : own[i]!))
  }
  const rest = otherPercent(categories)
  return categories.map(c => cents((income * (c.is_other ? rest : Number(c.percent))) / 100))
}

export type Allocation = {
  /** Money planned by every category together. */
  planned: number
  /** What is planned, as a percent of the income; null with no income to be a share of. */
  percent: number | null
  /** The income no category plans for; below zero when the plan is more than the income. */
  unallocated: number
}

/** How a period's `income` is split by the plan, all categories together; `months` as for plannedAmounts. */
export function allocation(categories: PlannedCategory[], income: number, mode: PlanMode, months = 1): Allocation {
  const planned = cents(plannedAmounts(categories, income, mode, months).reduce((s, n) => s + n, 0))
  if (mode === 'percent') {
    // "Other" makes it 100% unless the rest are already more.
    const percent = Math.max(100, sharePercent(categories))
    return { planned, percent, unallocated: cents(income - (income * percent) / 100) }
  }
  return {
    planned,
    percent: income > 0 ? tenths((planned / income) * 100) : null,
    unallocated: cents(income - planned)
  }
}
