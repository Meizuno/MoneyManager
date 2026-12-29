import type { Prisma } from '@prisma/client'
import {
  addDays,
  DEMO_EXPENSE_CATEGORIES,
  DEMO_INCOME_CATEGORIES,
  DEMO_LOAN,
  DEMO_RECURRING,
  eventsBetween,
  type DemoEvent
} from './demo-data'
import { getPrisma } from './db'
import { DEMO_USER_ID } from './demo-account'
import { materializeDue } from './recurring'

// The demo ledger behind /demo: one shared account, `demo`, that anyone may
// read and only a signed-in, allowed user may change (resolvePrincipal).
// It fills itself: every few minutes syncDemo writes whatever
// ./demo-data says has happened since the last run, so the day's groceries
// and lunches turn up as the day goes by. Once a day it is rebuilt from
// scratch — the last twelve months, as generated — which drops whatever was
// changed by hand. One run at a time, across replicas too: the whole run
// holds a transaction-level advisory lock.


const WINDOW_DAYS = 365
const LOCK = 727_001

/** The local minute in `timeZone`, "YYYY-MM-DDTHH:MM". */
export function localMinute(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00'
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`)

// The first date on or after `from` that falls on `dayOfMonth`.
function firstOn(from: string, dayOfMonth: number): string {
  let day = from
  while (Number(day.slice(8, 10)) !== dayOfMonth) day = addDays(day, 1)
  return day
}

type Tx = Prisma.TransactionClient

async function wipe(tx: Tx) {
  const where = { user_id: DEMO_USER_ID }
  await tx.income.deleteMany({ where })
  await tx.expense.deleteMany({ where })
  await tx.recurringTransaction.deleteMany({ where })
  await tx.expenseCategory.deleteMany({ where })
  await tx.incomeCategory.deleteMany({ where })
  await tx.budgetPlan.deleteMany({ where })
  await tx.debt.deleteMany({ where })
  await tx.personalAccessToken.deleteMany({ where })
}

// The fixed part: categories, the plan, the recurring transactions, the loan.
async function seedBase(tx: Tx, start: string) {
  const user_id = DEMO_USER_ID
  const expense = await tx.expenseCategory.createManyAndReturn({
    data: [
      ...DEMO_EXPENSE_CATEGORIES.map((c, position) => ({
        user_id, label: c.label, percent: c.percent, color: c.color, position, is_default: 'is_default' in c && c.is_default
      })),
      { user_id, label: 'Other', percent: 0, color: 'slate', position: DEMO_EXPENSE_CATEGORIES.length, is_other: true }
    ]
  })
  const income = await tx.incomeCategory.createManyAndReturn({
    data: [
      ...DEMO_INCOME_CATEGORIES.map((c, position) => ({
        user_id, label: c.label, color: c.color, position, is_default: 'is_default' in c && c.is_default
      })),
      { user_id, label: 'Other', color: 'slate', position: DEMO_INCOME_CATEGORIES.length, is_other: true }
    ]
  })
  const ids = {
    expense: new Map(expense.map(c => [c.label, c.id])),
    income: new Map(income.map(c => [c.label, c.id]))
  }
  await tx.recurringTransaction.createMany({
    data: DEMO_RECURRING.map((r) => {
      const first = asDate(firstOn(start, r.day))
      return {
        user_id, type: r.type, name: r.name, amount: r.amount, currency: null,
        category: ids[r.type].get(r.category)!, unit: 'month', every: 1, start_date: first, next_date: first
      }
    })
  })
  await tx.debt.create({
    data: {
      user_id, direction: 'borrowed', name: DEMO_LOAN.name, currency: null,
      entries: { create: [{ date: asDate(start), amount: DEMO_LOAN.amount, note: DEMO_LOAN.note }] }
    }
  })
  return ids
}

async function categoryIds(tx: Tx) {
  const where = { user_id: DEMO_USER_ID }
  const [expense, income] = await Promise.all([
    tx.expenseCategory.findMany({ where, select: { id: true, label: true } }),
    tx.incomeCategory.findMany({ where, select: { id: true, label: true } })
  ])
  return { expense: new Map(expense.map(c => [c.label, c.id])), income: new Map(income.map(c => [c.label, c.id])) }
}

// Write events. A transaction whose category a visitor has since deleted
// (or renamed) falls back to Other; a change to a debt that is gone, or was
// opened before the window, is skipped.
async function write(tx: Tx, events: DemoEvent[], ids: Awaited<ReturnType<typeof categoryIds>>): Promise<number> {
  const user_id = DEMO_USER_ID
  const rows = { expense: [] as Prisma.ExpenseCreateManyInput[], income: [] as Prisma.IncomeCreateManyInput[] }
  let written = 0
  for (const event of events) {
    const date = asDate(event.at.slice(0, 10))
    if (event.kind === 'expense' || event.kind === 'income') {
      const map = ids[event.kind]
      const category = map.get(event.category) ?? map.get('Other') ?? 0
      rows[event.kind].push({ user_id, date, name: event.name, amount: event.amount, currency: null, category })
      written++
    }
    else if (event.kind === 'debt-new') {
      await tx.debt.create({
        data: {
          user_id, direction: event.direction, name: event.name, currency: null,
          entries: { create: [{ date, amount: event.amount, note: event.note }] }
        }
      })
      written++
    }
    else if (event.kind === 'debt-change') {
      const debts = await tx.debt.findMany({
        where: { user_id, name: event.name },
        include: { entries: { select: { amount: true } } },
        orderBy: { id: 'desc' }
      })
      // The newest one still open — and, for a payback, owing at least that.
      const open = debts.find((d) => {
        const balance = d.entries.reduce((sum, e) => sum + Number(e.amount), 0)
        return balance > 0 && balance + event.amount >= 0
      })
      if (!open) continue
      await tx.debtEntry.create({ data: { debt_id: open.id, date, amount: event.amount, note: event.note } })
      written++
    }
  }
  if (rows.expense.length) await tx.expense.createMany({ data: rows.expense })
  if (rows.income.length) await tx.income.createMany({ data: rows.income })
  return written
}

/**
 * Bring the demo ledger up to `now`: rebuilt from scratch on the first run
 * of a new day, else whatever has happened since the last run added.
 */
export async function syncDemo(timeZone: string, now = new Date()): Promise<{ reset: boolean, written: number }> {
  const nowKey = localMinute(timeZone, now)
  const today = nowKey.slice(0, 10)
  const result = await getPrisma().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK})`
    const state = await tx.demoState.findUnique({ where: { id: 1 } })
    let after = state?.through ?? ''
    let ids
    const reset = state?.reset_on !== today
    if (reset) {
      const start = addDays(today, -WINDOW_DAYS)
      await wipe(tx)
      ids = await seedBase(tx, start)
      after = `${addDays(start, -1)}T23:59`
    }
    else {
      if (after >= nowKey) return { reset, written: 0 }
      ids = await categoryIds(tx)
    }
    const written = await write(tx, eventsBetween(after, nowKey), ids)
    await tx.demoState.upsert({
      where: { id: 1 },
      create: { id: 1, reset_on: today, through: nowKey },
      update: { reset_on: today, through: nowKey }
    })
    return { reset, written }
  }, { timeout: 120_000, maxWait: 10_000 })
  // Rent, salary and the rest are recurring transactions: written the usual way.
  await materializeDue(today, DEMO_USER_ID)
  return result
}
