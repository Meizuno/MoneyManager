import { describe, it, expect } from 'vitest'
import { allocation, isFixed, plannedAmount } from '../../../shared/utils/plan'

const share = (percent: number) => ({ percent, amount: null })
const fixed = (amount: number, percent = 10) => ({ percent, amount })

describe('what a category plans', () => {
  it('is its share of the income, or its exact amount whatever the income', () => {
    expect(plannedAmount(share(25), 40000)).toBe(10000)
    expect(plannedAmount(fixed(15000), 40000)).toBe(15000)
    expect(plannedAmount(fixed(15000), 0)).toBe(15000)
    expect(plannedAmount(share(25), 0)).toBe(0)
  })

  it('reads decimals that arrive as strings, and keeps whole cents', () => {
    expect(plannedAmount({ percent: '12.5', amount: null }, 333)).toBe(41.63)
    expect(plannedAmount({ percent: '0', amount: '1499.90' }, 0)).toBe(1499.9)
  })

  it('an amount of zero is an exact amount, not a share', () => {
    expect(isFixed(fixed(0))).toBe(true)
    expect(plannedAmount(fixed(0, 50), 1000)).toBe(0)
  })
})

describe('how a month is split', () => {
  it('takes shares of the whole income and exact amounts out of what is left', () => {
    expect(allocation([share(20), fixed(15000), share(10)], 50000)).toEqual({
      planned: 30000,
      fixed: 15000,
      sharePercent: 30,
      percent: 60,
      unallocated: 20000
    })
  })

  it('says when the plan is more than the income', () => {
    const plan = allocation([fixed(30000), share(50)], 50000)
    expect(plan.unallocated).toBe(-5000)
    expect(plan.percent).toBe(110)
  })

  it('has no percent of an income that is not there', () => {
    expect(allocation([fixed(1000), share(40)], 0)).toEqual({
      planned: 1000,
      fixed: 1000,
      sharePercent: 40,
      percent: null,
      unallocated: -1000
    })
  })
})
