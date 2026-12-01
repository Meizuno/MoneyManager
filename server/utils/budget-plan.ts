import type { PlanMode } from '#shared/utils/plan'
import { otherPercent, PLAN_MODES } from '#shared/utils/plan'
import { getPrisma } from './db'

// How the user plans every expense category at once (shared/utils/plan.ts):
// by shares of the month's income, or by exact amounts. Kept in
// budget_plans; no row is a plan by shares.

export async function planModeScoped(viewerId: string): Promise<PlanMode> {
  const row = await getPrisma().budgetPlan.findUnique({ where: { user_id: viewerId } })
  const mode = row?.mode as PlanMode | undefined
  return mode && PLAN_MODES.includes(mode) ? mode : 'percent'
}

// Switching to amounts gives every category that has none yet what its
// share comes to of `income` — the month the person is looking at — rounded
// to whole money, so the plan starts where it was. Shares and amounts are
// both kept, so switching back and forth loses neither. "Other" starts at
// what it took by shares: what the rest left of 100%.
export async function setPlanModeScoped(viewerId: string, mode: PlanMode, income: number): Promise<PlanMode> {
  const db = getPrisma()
  const seed = mode === 'amount'
    ? await db.expenseCategory.findMany({ where: { user_id: viewerId }, select: { id: true, percent: true, amount: true, is_other: true } })
    : []
  const rest = otherPercent(seed.map(c => ({ percent: Number(c.percent), amount: null, is_other: c.is_other })))
  await db.$transaction([
    ...seed.filter(c => c.amount === null).map(c => db.expenseCategory.updateMany({
      where: { id: c.id, user_id: viewerId },
      data: { amount: Math.round((income * (c.is_other ? rest : Number(c.percent))) / 100) }
    })),
    db.budgetPlan.upsert({ where: { user_id: viewerId }, create: { user_id: viewerId, mode }, update: { mode } })
  ])
  return mode
}
