import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Prisma, type PrismaClient } from '@prisma/client'
import {
  addDebtEntryScoped,
  createDebtScoped,
  deleteDebtEntryScoped,
  deleteDebtScoped,
  listDebtsScoped,
  updateDebtEntryScoped,
  updateDebtScoped
} from '../../../server/utils/debts'
import { DebtEntryNotFound, DebtNotFound } from '../../../server/utils/errors'

// Debts against an in-memory fake Prisma: the balance is the sum of the
// entries, a debt is only ever found through its owner, and the history
// keeps at least one entry.
const { dbRef } = vi.hoisted(() => ({ dbRef: { current: null as unknown } }))
vi.mock('../../../server/utils/db', () => ({
  getPrisma: () => dbRef.current as unknown as PrismaClient
}))

const d = (s: string) => new Date(`${s}T00:00:00.000Z`)

type Entry = { id: number, debt_id: number, date: Date, amount: Prisma.Decimal, note: string }
type Row = { id: number, user_id: string, direction: string, name: string, currency: string | null, created_at: Date }

function makeDb(debts: Row[] = [], entries: Omit<Entry, 'amount'> & { amount: number }[] = []) {
  const rows = new Map(debts.map(r => [r.id, { ...r }]))
  let list: Entry[] = (entries as (Omit<Entry, 'amount'> & { amount: number })[]).map(e => ({ ...e, amount: new Prisma.Decimal(e.amount) }))
  let nextDebt = 100
  let nextEntry = 1000
  const withEntries = (r: Row) => ({
    ...r,
    entries: list
      .filter(e => e.debt_id === r.id)
      .sort((a, b) => b.date.getTime() - a.date.getTime() || b.id - a.id)
  })
  const matches = (r: Row, where: { id?: number, user_id?: string }) =>
    (where.id === undefined || r.id === where.id) && (where.user_id === undefined || r.user_id === where.user_id)
  return {
    rows,
    get entries() { return list },
    debt: {
      findFirst: vi.fn(async ({ where }: { where: { id: number, user_id: string } }) => {
        const r = [...rows.values()].find(r => matches(r, where))
        return r ? withEntries(r) : null
      }),
      findMany: vi.fn(async ({ where }: { where: { user_id: string } }) =>
        [...rows.values()].filter(r => matches(r, where)).map(withEntries)),
      create: vi.fn(async ({ data }: { data: Omit<Row, 'id' | 'created_at'> & { entries: { create: { date: Date, amount: number, note: string }[] } } }) => {
        const { entries: nested, ...rest } = data
        const row: Row = { ...rest, id: nextDebt++, created_at: d('2026-12-01') }
        rows.set(row.id, row)
        for (const e of nested.create) list.push({ ...e, id: nextEntry++, debt_id: row.id, amount: new Prisma.Decimal(e.amount) })
        return withEntries(row)
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: number, user_id: string }, data: Partial<Row> }) => {
        for (const r of rows.values()) if (matches(r, where)) Object.assign(r, data)
        return { count: 1 }
      }),
      deleteMany: vi.fn(async ({ where }: { where: { id: number, user_id: string } }) => {
        for (const r of [...rows.values()]) {
          if (matches(r, where)) {
            rows.delete(r.id)
            list = list.filter(e => e.debt_id !== r.id)
          }
        }
        return { count: 1 }
      })
    },
    debtEntry: {
      create: vi.fn(async ({ data }: { data: { debt_id: number, date: Date, amount: number, note: string } }) => {
        const e = { ...data, id: nextEntry++, amount: new Prisma.Decimal(data.amount) }
        list.push(e)
        return e
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: number, debt_id: number }, data: { amount?: number, date?: Date, note?: string } }) => {
        for (const e of list) {
          if (e.id === where.id && e.debt_id === where.debt_id) {
            Object.assign(e, { ...data, ...(data.amount !== undefined ? { amount: new Prisma.Decimal(data.amount) } : {}) })
          }
        }
        return { count: 1 }
      }),
      deleteMany: vi.fn(async ({ where }: { where: { id: number, debt_id: number } }) => {
        list = list.filter(e => !(e.id === where.id && e.debt_id === where.debt_id))
        return { count: 1 }
      })
    }
  }
}

const petr: Row = { id: 1, user_id: 'u1', direction: 'lent', name: 'Petr', currency: null, created_at: d('2026-10-01') }
let db: ReturnType<typeof makeDb>

beforeEach(() => {
  db = makeDb([petr, { ...petr, id: 2, user_id: 'u2', name: 'Someone else' }], [
    { id: 10, debt_id: 1, date: d('2026-10-01'), amount: 5000, note: 'for the car' },
    { id: 11, debt_id: 1, date: d('2026-11-15'), amount: -2000, note: 'paid back' },
    { id: 20, debt_id: 2, date: d('2026-10-01'), amount: 900, note: '' }
  ])
  dbRef.current = db
})

describe('debts', () => {
  it('a debt owes the sum of its entries, history newest first', async () => {
    const [debt] = await listDebtsScoped('u1')
    expect(debt).toMatchObject({ id: 1, balance: 3000, settled: false, updated: '2026-11-15' })
    expect(debt!.entries.map(e => [e.date, e.amount, e.note])).toEqual([
      ['2026-11-15', -2000, 'paid back'],
      ['2026-10-01', 5000, 'for the car']
    ])
  })

  it('lists only the viewer\'s debts', async () => {
    expect((await listDebtsScoped('u1')).map(d => d.name)).toEqual(['Petr'])
  })

  it('creates a debt with its first entry', async () => {
    const debt = await createDebtScoped('u1', { direction: 'borrowed', name: 'Bank', amount: 1200.5, currency: 'EUR', date: '2026-12-20', note: 'loan' })
    expect(debt).toMatchObject({ direction: 'borrowed', name: 'Bank', currency: 'EUR', balance: 1200.5, settled: false })
    expect(debt.entries).toEqual([{ id: expect.any(Number), date: '2026-12-20', amount: 1200.5, note: 'loan' }])
  })

  it('a change moves the balance, and paying it all back settles it', async () => {
    expect((await addDebtEntryScoped('u1', 1, { amount: 1000, date: '2026-12-01', note: 'more' })).balance).toBe(4000)
    const settled = await addDebtEntryScoped('u1', 1, { amount: -4000, date: '2026-12-20', note: 'all back' })
    expect(settled).toMatchObject({ balance: 0, settled: true, updated: '2026-12-20' })
  })

  it('sums as decimals: 0.1 + 0.2 paid back against 0.3 is settled', async () => {
    const debt = await createDebtScoped('u1', { direction: 'lent', name: 'Coins', amount: 0.3, currency: null, date: '2026-12-01', note: '' })
    await addDebtEntryScoped('u1', debt.id, { amount: -0.1, date: '2026-12-02', note: '' })
    expect((await addDebtEntryScoped('u1', debt.id, { amount: -0.2, date: '2026-12-03', note: '' })).settled).toBe(true)
  })

  it('open debts come before settled ones', async () => {
    const closed = await createDebtScoped('u1', { direction: 'lent', name: 'Anna', amount: 100, currency: null, date: '2026-12-25', note: '' })
    await addDebtEntryScoped('u1', closed.id, { amount: -100, date: '2026-12-26', note: '' })
    expect((await listDebtsScoped('u1')).map(d => d.name)).toEqual(['Petr', 'Anna'])
  })

  it('renames and turns a debt around', async () => {
    expect(await updateDebtScoped('u1', 1, { name: 'Petr N.', direction: 'borrowed' })).toMatchObject({ name: 'Petr N.', direction: 'borrowed', balance: 3000 })
  })

  it('corrects an entry', async () => {
    const debt = await updateDebtEntryScoped('u1', 1, 11, { amount: -2500, note: 'paid back, cash' })
    expect(debt.balance).toBe(2500)
    expect(debt.entries[0]).toMatchObject({ amount: -2500, note: 'paid back, cash' })
  })

  it('deletes an entry but keeps the last one', async () => {
    expect((await deleteDebtEntryScoped('u1', 1, 11)).balance).toBe(5000)
    await expect(deleteDebtEntryScoped('u1', 1, 10)).rejects.toMatchObject({ statusCode: 400 })
  })

  it('deletes a debt with its history', async () => {
    expect(await deleteDebtScoped('u1', 1)).toEqual({ deleted: 1 })
    expect(db.entries.some(e => e.debt_id === 1)).toBe(false)
  })

  it('never reaches another user\'s debt or an entry of another debt', async () => {
    await expect(addDebtEntryScoped('u1', 2, { amount: 1, date: '2026-12-01', note: '' })).rejects.toBeInstanceOf(DebtNotFound)
    await expect(updateDebtScoped('u1', 2, { name: 'x' })).rejects.toBeInstanceOf(DebtNotFound)
    await expect(deleteDebtScoped('u1', 2)).rejects.toBeInstanceOf(DebtNotFound)
    await expect(updateDebtEntryScoped('u1', 1, 20, { note: 'x' })).rejects.toBeInstanceOf(DebtEntryNotFound)
    await expect(deleteDebtEntryScoped('u1', 1, 20)).rejects.toBeInstanceOf(DebtEntryNotFound)
    expect(db.entries.find(e => e.id === 20)?.note).toBe('')
  })
})
