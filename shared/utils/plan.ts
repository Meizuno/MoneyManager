// How an expense category's plan turns into money for a month — one rule for
// the overview's budget, the plan page and the MCP preview.
//
// A category plans either a share of the month's income (`percent`) or an
// exact amount (`amount`, set): rent, a loan, a subscription. A share is
// always of the whole income, as it was before amounts existed, so a plan
// made of shares means what it meant; an exact amount is simply taken out of
// what is left unplanned.

export type PlannedCategory = {
  // Decimals arrive as strings from Prisma when they are not converted first.
  percent: number | string
  amount: number | string | null
}

const cents = (n: number) => Math.round(n * 100) / 100

/** Whether the category plans an exact amount rather than a share. */
export function isFixed(c: PlannedCategory): boolean {
  return c.amount !== null && c.amount !== undefined
}

/** What the category plans out of a month with `income`: its amount, or its share of the income. */
export function plannedAmount(c: PlannedCategory, income: number): number {
  return isFixed(c) ? cents(Number(c.amount)) : cents((income * Number(c.percent)) / 100)
}

export type Allocation = {
  /** Money planned by every category together. */
  planned: number
  /** Of which, the exact amounts. */
  fixed: number
  /** The shares of the categories that plan one, added up (in percent). */
  sharePercent: number
  /** What is planned, as a percent of the income; null when there is no income to be a share of. */
  percent: number | null
  /** The income no category plans for; below zero when the plan is more than the income. */
  unallocated: number
}

/** How a month's `income` is split by the plan, all categories together. */
export function allocation(categories: PlannedCategory[], income: number): Allocation {
  let fixed = 0
  let sharePercent = 0
  for (const c of categories) {
    if (isFixed(c)) fixed += Number(c.amount)
    else sharePercent += Number(c.percent)
  }
  const planned = cents(categories.reduce((s, c) => s + plannedAmount(c, income), 0))
  return {
    planned,
    fixed: cents(fixed),
    sharePercent: Math.round(sharePercent * 100) / 100,
    percent: income > 0 ? Math.round((planned / income) * 1000) / 10 : null,
    unallocated: cents(income - planned)
  }
}
