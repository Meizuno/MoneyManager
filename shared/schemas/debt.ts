import { z } from 'zod'
import { amountSchema, currencySchema, isoDateSchema } from './transaction'

// Debt request shapes, shared across client and server. A debt is money
// lent to someone ('lent': they owe me) or borrowed from someone
// ('borrowed': I owe them). It does not touch incomes, expenses or the
// budget. Its amount is the sum of its entries: each entry is a signed
// change with a date and a note, positive when the debt grows (lent or
// borrowed more), negative when it shrinks (paid back). A debt whose
// entries sum to zero is settled.

export const DEBT_DIRECTIONS = ['lent', 'borrowed'] as const
export const debtDirectionSchema = z.enum(DEBT_DIRECTIONS)
export type DebtDirection = z.infer<typeof debtDirectionSchema>

const positiveAmountSchema = amountSchema.refine(n => n > 0, { message: 'Amount must be above zero' })
const changeSchema = amountSchema.refine(n => n !== 0, { message: 'The change cannot be zero' })
const noteSchema = z.string().trim().max(500, 'The note is too long')
const nameSchema = z.string().trim().min(1, 'Name is required').max(200, 'The name is too long')

// POST /api/debts. The amount is the first entry, on `date`.
export const createDebtSchema = z.object({
  direction: debtDirectionSchema,
  name: nameSchema,
  amount: positiveAmountSchema,
  currency: currencySchema,
  date: isoDateSchema,
  note: noteSchema.default('')
})
export type CreateDebtInput = z.infer<typeof createDebtSchema>
export type CreateDebtPayload = z.input<typeof createDebtSchema>

// PUT /api/debts/[id]. Who and which way; the amount moves by entries.
export const updateDebtSchema = z.object({
  name: nameSchema.optional(),
  direction: debtDirectionSchema.optional(),
  currency: currencySchema
})
export type UpdateDebtInput = z.infer<typeof updateDebtSchema>
export type UpdateDebtPayload = z.input<typeof updateDebtSchema>

// POST /api/debts/[id]/entries: a change, signed (+ grows, − paid back).
export const createDebtEntrySchema = z.object({
  amount: changeSchema,
  date: isoDateSchema,
  note: noteSchema.default('')
})
export type CreateDebtEntryInput = z.infer<typeof createDebtEntrySchema>
export type CreateDebtEntryPayload = z.input<typeof createDebtEntrySchema>

// PUT /api/debts/[id]/entries/[entryId]: correct an entry.
export const updateDebtEntrySchema = z.object({
  amount: changeSchema.optional(),
  date: isoDateSchema.optional(),
  note: noteSchema.optional()
})
export type UpdateDebtEntryInput = z.infer<typeof updateDebtEntrySchema>
export type UpdateDebtEntryPayload = z.input<typeof updateDebtEntrySchema>

export type DebtEntry = {
  id: number
  date: string
  amount: number
  note: string
}

// Wire shape. `balance` is the sum of the entries; `entries` are newest
// first; `updated` is the date of the newest entry.
export type Debt = {
  id: number
  direction: DebtDirection
  name: string
  currency: string | null
  balance: number
  settled: boolean
  updated: string
  created_at: string
  entries: DebtEntry[]
}
