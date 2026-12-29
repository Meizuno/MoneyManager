import { describe, it, expect } from 'vitest'
import { addDays, eventsBetween, eventsOfDay } from '../../../server/utils/demo-data'

// The demo household's activity is a pure function of the date.
describe('demo activity', () => {
  it('is the same every time for a day, and differs between days', () => {
    expect(eventsOfDay('2026-12-29')).toEqual(eventsOfDay('2026-12-29'))
    expect(eventsOfDay('2026-12-29')).not.toEqual(eventsOfDay('2026-12-30'))
  })

  it('happens through the day, in order, on that day', () => {
    for (let day = '2026-11-01'; day <= '2026-11-30'; day = addDays(day, 1)) {
      const events = eventsOfDay(day)
      expect(events.map(e => e.at)).toEqual([...events.map(e => e.at)].sort())
      for (const e of events) expect(e.at).toMatch(new RegExp(`^${day}T([01]\\d|2[0-3]):[0-5]\\d$`))
    }
  })

  it('fills a year with a plausible amount of everything', () => {
    const year = eventsBetween('2025-12-31T23:59', '2026-12-31T23:59')
    const count = (kind: string) => year.filter(e => e.kind === kind).length
    expect(count('expense')).toBeGreaterThan(600)
    expect(count('expense')).toBeLessThan(1300)
    expect(count('income')).toBeGreaterThan(5)
    expect(count('debt-new')).toBe(12)
    for (const e of year) if (e.kind === 'expense' || e.kind === 'income') expect(e.amount).toBeGreaterThan(0)
  })

  it('pays the parents back on the 25th, and every friend after lending', () => {
    expect(eventsOfDay('2026-12-25')).toContainEqual(expect.objectContaining({ kind: 'debt-change', name: 'Parents, flat deposit', amount: -2000 }))
    const events = eventsBetween('2026-01-01T00:00', '2027-03-01T00:00')
    for (const lent of events.filter(e => e.kind === 'debt-new')) {
      const back = events.find(e => e.kind === 'debt-change' && e.name === lent.name && e.at > lent.at)
      expect(back, lent.name).toBeDefined()
      if (back?.kind === 'debt-change' && lent.kind === 'debt-new') expect(back.amount).toBe(-lent.amount)
    }
  })

  it('writes what falls after one minute and up to another, once', () => {
    const day = eventsOfDay('2026-12-29')
    const noon = eventsBetween('2026-12-28T23:59', '2026-12-29T12:00')
    const rest = eventsBetween('2026-12-29T12:00', '2026-12-29T23:59')
    expect([...noon, ...rest]).toEqual(day)
    expect(noon.every(e => e.at <= '2026-12-29T12:00')).toBe(true)
  })
})
