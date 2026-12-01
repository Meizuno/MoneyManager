import { describe, it, expect } from 'vitest'
import { createExpenseCategorySchema, updateExpenseCategorySchema } from '../../../shared/schemas/expense-category'

describe('an expense category plans a share or an exact amount', () => {
  it('is a share unless an amount is given', () => {
    expect(createExpenseCategorySchema.parse({ label: 'Food' })).toEqual({ label: 'Food', percent: 10, amount: null })
    expect(createExpenseCategorySchema.parse({ label: 'Rent', percent: 0, amount: 15000 })).toMatchObject({ amount: 15000 })
  })

  it('reads an amount sent as a string, and a zero amount stays an amount', () => {
    expect(createExpenseCategorySchema.parse({ label: 'Rent', amount: '1499.90' }).amount).toBe(1499.9)
    expect(createExpenseCategorySchema.parse({ label: 'Gym', amount: 0 }).amount).toBe(0)
  })

  it('becomes a share again with null, and is left alone when the amount is not sent', () => {
    expect(updateExpenseCategorySchema.parse({ amount: null })).toEqual({ amount: null })
    expect(updateExpenseCategorySchema.parse({ label: 'Rent' })).toEqual({ label: 'Rent' })
  })

  it.each([-1, 100_000_000, Number.NaN, 'lots'])('refuses %s as an amount', amount => {
    expect(updateExpenseCategorySchema.safeParse({ amount }).success).toBe(false)
  })
})
