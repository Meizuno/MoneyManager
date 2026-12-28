import { Prisma } from '@prisma/client'
import type {
  CreateDebtEntryInput,
  CreateDebtInput,
  Debt,
  DebtDirection,
  UpdateDebtEntryInput,
  UpdateDebtInput
} from '#shared/schemas/debt'
import { getPrisma } from './db'
import { DebtEntryNotFound, DebtNotFound, DomainError } from './errors'

// Single home for debt data access, shared by the HTTP API and the MCP
// tools. Every query is scoped to the viewer: a debt is found by id AND
// user_id, and an entry only through its debt, so one user can never read
// or touch another's. Debts are kept apart from incomes, expenses and the
// budget; nothing here writes a transaction.

type EntryRow = { id: number, date: Date, amount: Prisma.Decimal, note: string }
type DebtRow = {
  id: number
  direction: string
  name: string
  currency: string | null
  created_at: Date
  entries: EntryRow[]
}

const day = (d: Date) => d.toISOString().slice(0, 10)
const asDate = (d: string) => new Date(`${d}T00:00:00.000Z`)

const withEntries = {
  entries: { orderBy: [{ date: 'desc' }, { id: 'desc' }] }
} satisfies Prisma.DebtInclude

export function toDebt(row: DebtRow): Debt {
  // Summed as decimals, so 0.1 + 0.2 paid back against 0.3 is settled.
  const balance = row.entries.reduce((sum, e) => sum.plus(e.amount), new Prisma.Decimal(0))
  return {
    id: row.id,
    direction: row.direction as DebtDirection,
    name: row.name,
    currency: row.currency,
    balance: balance.toNumber(),
    settled: balance.isZero(),
    updated: row.entries[0] ? day(row.entries[0].date) : day(row.created_at),
    created_at: row.created_at.toISOString(),
    entries: row.entries.map(e => ({ id: e.id, date: day(e.date), amount: Number(e.amount), note: e.note }))
  }
}

async function loadScoped(viewerId: string, id: number): Promise<DebtRow> {
  const row = await getPrisma().debt.findFirst({ where: { id, user_id: viewerId }, include: withEntries })
  if (!row) throw new DebtNotFound(id)
  return row
}

// Open debts first, each group by its latest change, newest first.
export async function listDebtsScoped(viewerId: string): Promise<Debt[]> {
  const rows = await getPrisma().debt.findMany({ where: { user_id: viewerId }, include: withEntries })
  return rows
    .map(toDebt)
    .sort((a, b) => Number(a.settled) - Number(b.settled) || b.updated.localeCompare(a.updated) || b.id - a.id)
}

export async function getDebtScoped(viewerId: string, id: number): Promise<Debt> {
  return toDebt(await loadScoped(viewerId, id))
}

export async function createDebtScoped(viewerId: string, input: CreateDebtInput): Promise<Debt> {
  const row = await getPrisma().debt.create({
    data: {
      user_id: viewerId,
      direction: input.direction,
      name: input.name,
      currency: input.currency ?? null,
      entries: { create: [{ date: asDate(input.date), amount: input.amount, note: input.note }] }
    },
    include: withEntries
  })
  return toDebt(row)
}

export async function updateDebtScoped(viewerId: string, id: number, input: UpdateDebtInput): Promise<Debt> {
  await loadScoped(viewerId, id)
  await getPrisma().debt.updateMany({
    where: { id, user_id: viewerId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.direction !== undefined ? { direction: input.direction } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {})
    }
  })
  return getDebtScoped(viewerId, id)
}

export async function deleteDebtScoped(viewerId: string, id: number): Promise<{ deleted: number }> {
  await loadScoped(viewerId, id)
  // Entries go with it (ON DELETE CASCADE).
  await getPrisma().debt.deleteMany({ where: { id, user_id: viewerId } })
  return { deleted: id }
}

export async function addDebtEntryScoped(viewerId: string, debtId: number, input: CreateDebtEntryInput): Promise<Debt> {
  await loadScoped(viewerId, debtId)
  await getPrisma().debtEntry.create({
    data: { debt_id: debtId, date: asDate(input.date), amount: input.amount, note: input.note }
  })
  return getDebtScoped(viewerId, debtId)
}

function entryOf(debt: DebtRow, entryId: number): EntryRow {
  const entry = debt.entries.find(e => e.id === entryId)
  if (!entry) throw new DebtEntryNotFound(entryId)
  return entry
}

export async function updateDebtEntryScoped(
  viewerId: string,
  debtId: number,
  entryId: number,
  input: UpdateDebtEntryInput
): Promise<Debt> {
  entryOf(await loadScoped(viewerId, debtId), entryId)
  await getPrisma().debtEntry.updateMany({
    where: { id: entryId, debt_id: debtId },
    data: {
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      ...(input.date !== undefined ? { date: asDate(input.date) } : {}),
      ...(input.note !== undefined ? { note: input.note } : {})
    }
  })
  return getDebtScoped(viewerId, debtId)
}

// The last entry stays: a debt with none would have no amount and no date.
// Taking the whole debt away is deleteDebtScoped.
export async function deleteDebtEntryScoped(viewerId: string, debtId: number, entryId: number): Promise<Debt> {
  const debt = await loadScoped(viewerId, debtId)
  entryOf(debt, entryId)
  if (debt.entries.length === 1) {
    throw new DomainError(400, 'Last entry', 'A debt keeps at least one entry. Delete the debt instead')
  }
  await getPrisma().debtEntry.deleteMany({ where: { id: entryId, debt_id: debtId } })
  return getDebtScoped(viewerId, debtId)
}
