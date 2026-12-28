import { describe, it, expect } from 'vitest'
import {
  createDebtEntrySchema,
  createDebtSchema,
  updateDebtSchema
} from '../../../shared/schemas/debt'

describe('createDebtSchema', () => {
  const base = { direction: 'lent', name: ' Petr ', amount: '1 250,50', date: '2026-12-20' }

  it('trims, parses the amount and defaults the note', () => {
    expect(createDebtSchema.parse({ ...base, currency: ' ' })).toEqual({
      direction: 'lent', name: 'Petr', amount: 1250.5, currency: null, date: '2026-12-20', note: ''
    })
  })

  it('wants a positive amount, a name, a known direction and a date', () => {
    expect(createDebtSchema.safeParse({ ...base, amount: 0 }).success).toBe(false)
    expect(createDebtSchema.safeParse({ ...base, amount: -5 }).success).toBe(false)
    expect(createDebtSchema.safeParse({ ...base, name: '  ' }).success).toBe(false)
    expect(createDebtSchema.safeParse({ ...base, direction: 'gift' }).success).toBe(false)
    expect(createDebtSchema.safeParse({ ...base, date: '20.12.2026' }).success).toBe(false)
  })
})

describe('createDebtEntrySchema', () => {
  it('takes a signed change, never zero', () => {
    expect(createDebtEntrySchema.parse({ amount: -2000, date: '2026-12-20' })).toEqual({ amount: -2000, date: '2026-12-20', note: '' })
    expect(createDebtEntrySchema.safeParse({ amount: 0, date: '2026-12-20' }).success).toBe(false)
  })
})

describe('updateDebtSchema', () => {
  it('leaves out what is not given', () => {
    expect(updateDebtSchema.parse({ name: 'Anna' })).toEqual({ name: 'Anna' })
  })
})
