import { describe, it, expect } from 'vitest'
import { allocation, otherPercent, plannedAmounts, sharePercent } from '../../../shared/utils/plan'

const cat = (percent: number, amount: number | null = null) => ({ percent, amount, is_other: false })
const other = { percent: 0, amount: null, is_other: true }

describe('a plan by shares', () => {
  const plan = [cat(25), cat(14), other]

  it('gives Other what the rest leave of 100%', () => {
    expect(sharePercent(plan)).toBe(39)
    expect(otherPercent(plan)).toBe(61)
    expect(plannedAmounts(plan, 1000, 'percent')).toEqual([250, 140, 610])
  })

  it('so it always speaks for the whole income, unless the rest are over', () => {
    expect(allocation(plan, 1000, 'percent')).toEqual({ planned: 1000, percent: 100, unallocated: 0 })
    const over = [cat(70), cat(50), other]
    expect(otherPercent(over)).toBe(0)
    expect(allocation(over, 1000, 'percent')).toEqual({ planned: 1200, percent: 120, unallocated: -200 })
  })

  it('ignores the amounts it also keeps', () => {
    expect(plannedAmounts([cat(10, 9999), other], 1000, 'percent')).toEqual([100, 900])
  })

  it('reads decimals that arrive as strings', () => {
    expect(plannedAmounts([{ percent: '12.5', amount: null }], 333, 'percent')).toEqual([41.63])
  })
})

describe('a plan by amounts', () => {
  // Other set to 0, so what the rest leave stays unallocated.
  const plan = [cat(25, 15000), cat(14, null), { ...other, amount: 0 }]

  it('plans each amount whatever the income; a category without one plans nothing', () => {
    expect(plannedAmounts(plan, 0, 'amount')).toEqual([15000, 0, 0])
  })

  it('gives an Other without an amount what the rest leave of the income, never below 0', () => {
    expect(plannedAmounts([cat(0, 15000), cat(0, 5000), other], 50000, 'amount')).toEqual([15000, 5000, 30000])
    expect(plannedAmounts([cat(0, 15000), other], 10000, 'amount')).toEqual([15000, 0])
    expect(plannedAmounts([cat(0, 15000), { ...other, amount: '' }], 20000, 'amount', 1)).toEqual([15000, 5000])
    expect(plannedAmounts([cat(0, 1000), other], 30000, 'amount', 12)).toEqual([12000, 18000])
    expect(allocation([cat(0, 15000), other], 50000, 'amount')).toEqual({ planned: 50000, percent: 100, unallocated: 0 })
  })

  it('lets Other have an amount of its own', () => {
    expect(plannedAmounts([cat(25, 15000), { ...other, amount: 3000 }], 0, 'amount', 2)).toEqual([30000, 6000])
  })

  it('leaves the rest of the income unallocated, or says by how much it is over', () => {
    expect(allocation(plan, 50000, 'amount')).toEqual({ planned: 15000, percent: 30, unallocated: 35000 })
    expect(allocation(plan, 10000, 'amount')).toEqual({ planned: 15000, percent: 150, unallocated: -5000 })
    expect(allocation(plan, 0, 'amount').percent).toBeNull()
  })
})

describe('a period longer than a month', () => {
  const plan = [cat(25, 15000), cat(10, 2000), { ...other, amount: 0 }]

  it('plans each amount once a month: a year twelve times', () => {
    expect(plannedAmounts(plan, 600000, 'amount', 12)).toEqual([180000, 24000, 0])
    expect(allocation(plan, 600000, 'amount', 12)).toEqual({ planned: 204000, percent: 34, unallocated: 396000 })
  })

  it("leaves shares alone: they are of the period's income already", () => {
    expect(plannedAmounts(plan, 600000, 'percent', 12)).toEqual([150000, 60000, 390000])
  })
})
