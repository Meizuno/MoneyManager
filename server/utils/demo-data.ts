// What happens in the demo ledger (/demo), as a pure function of the date:
// a plausible household in Prague — groceries most evenings, lunches on
// workdays, outings at weekends, a freelance job now and then, a friend
// borrowing a little and paying it back. Every day draws from a generator
// seeded by that day, so a day looks the same however often the ledger is
// rebuilt, and each new day brings something new. The fixed part — the
// categories, the plan, rent and salary as recurring transactions, a loan
// from the parents — is DEMO_BASE. server/utils/demo.ts writes it all.

export type DemoTransaction = {
  kind: 'expense' | 'income'
  name: string
  amount: number
  category: string
}
export type DemoDebtNew = { kind: 'debt-new', direction: 'lent' | 'borrowed', name: string, amount: number, note: string }
export type DemoDebtChange = { kind: 'debt-change', name: string, amount: number, note: string }

// `at` is the local minute it happens, "YYYY-MM-DDTHH:MM" in the app's zone.
export type DemoEvent = { at: string } & (DemoTransaction | DemoDebtNew | DemoDebtChange)

// FNV-1a, then mulberry32: small, fast and the same everywhere.
function seeded(key: string): () => number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  let a = h >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Rng = () => number
const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!
const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min)
const pad = (n: number) => String(n).padStart(2, '0')
const minute = (rng: Rng, fromHour: number, toHour: number) => {
  const m = Math.floor(between(rng, fromHour * 60, toHour * 60))
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}
// Shop prices: whole crowns, often ending in .90.
const price = (rng: Rng, min: number, max: number) => {
  const whole = Math.round(between(rng, min, max))
  return rng() < 0.4 ? whole + 0.9 : whole
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const weekday = (day: string) => new Date(`${day}T00:00:00.000Z`).getUTCDay() // 0 Sunday

export const DEMO_EXPENSE_CATEGORIES = [
  { label: 'Housing', percent: 26, color: 'cyan' },
  { label: 'Groceries', percent: 16, color: 'emerald', is_default: true },
  { label: 'Savings', percent: 12, color: 'indigo' },
  { label: 'Eating out', percent: 9, color: 'amber' },
  { label: 'Transport', percent: 6, color: 'sky' },
  { label: 'Fun', percent: 6, color: 'pink' },
  { label: 'Bills', percent: 5, color: 'violet' },
  { label: 'Health', percent: 3, color: 'rose' }
] as const

export const DEMO_INCOME_CATEGORIES = [
  { label: 'Salary', color: 'cyan', is_default: true },
  { label: 'Side work', color: 'emerald' },
  { label: 'Gifts', color: 'amber' }
] as const

// Monthly, on `day` of the month, from the first such day in the window.
export const DEMO_RECURRING = [
  { type: 'income', name: 'Salary', amount: 68000, category: 'Salary', day: 10 },
  { type: 'expense', name: 'Rent', amount: 16500, category: 'Housing', day: 1 },
  { type: 'expense', name: 'Savings account', amount: 8000, category: 'Savings', day: 11 },
  { type: 'expense', name: 'Electricity & gas', amount: 2150, category: 'Bills', day: 20 },
  { type: 'expense', name: 'Phone & internet', amount: 799, category: 'Bills', day: 15 },
  { type: 'expense', name: 'Netflix', amount: 299, category: 'Bills', day: 17 },
  { type: 'expense', name: 'Gym', amount: 890, category: 'Health', day: 5 }
] as const

// Borrowed when the window opens, paid off on the 25th of every month.
export const DEMO_LOAN = { name: 'Parents, flat deposit', amount: 60000, note: 'for the deposit', monthly: 2000 }

const FRIENDS = [
  ['Ondra', 'concert tickets'],
  ['Petra', 'birthday present for Jana'],
  ['Martin', 'ski trip'],
  ['Lucie', 'dinner'],
  ['Tomáš', 'train tickets'],
  ['Eva', 'furniture from IKEA']
] as const

// A friend borrows something once a month and pays it all back 4–24 days
// later.
function friendLoan(month: string) {
  const rng = seeded(`friend:${month}`)
  // In turn, so the same friend never has two loans open at once.
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))
  const [who, what] = FRIENDS[index % FRIENDS.length]!
  const lent = `${month}-${pad(1 + Math.floor(rng() * 20))}`
  return {
    name: `${who}, ${what}`,
    amount: pick(rng, [600, 900, 1200, 1500, 2400, 3000]),
    lent,
    lentAt: minute(rng, 18, 22),
    back: addDays(lent, 4 + Math.floor(rng() * 21)),
    backAt: minute(rng, 9, 21),
    howBack: pick(rng, ['paid back', 'sent by bank transfer', 'paid back in cash'])
  }
}

/** Everything that happens on `day` (YYYY-MM-DD), in order. */
export function eventsOfDay(day: string): DemoEvent[] {
  const rng = seeded(`day:${day}`)
  const wd = weekday(day)
  const workday = wd >= 1 && wd <= 5
  const events: DemoEvent[] = []
  const tx = (at: string, kind: DemoTransaction['kind'], name: string, amount: number, category: string) =>
    events.push({ at: `${day}T${at}`, kind, name, amount, category })

  if (workday && rng() < 0.65) tx(minute(rng, 11, 14), 'expense', pick(rng, ['Lunch', 'Lunch', 'Bistro', 'Bakery']), price(rng, 140, 290), 'Eating out')
  if (rng() < 0.35) tx(minute(rng, 7, 10), 'expense', 'Coffee', price(rng, 59, 95), 'Eating out')
  if (rng() < 0.7) tx(minute(rng, 16, 20), 'expense', pick(rng, ['Albert', 'Lidl', 'Billa', 'Kaufland', 'Tesco']), price(rng, 150, 900), 'Groceries')
  if (rng() < 0.22) tx(minute(rng, 7, 22), 'expense', pick(rng, ['Bolt', 'Fuel', 'Train ticket', 'Parking']), price(rng, 70, 900), 'Transport')
  if (!workday && rng() < 0.55) {
    tx(minute(rng, 14, 21), 'expense', pick(rng, ['Cinema', 'Concert', 'Bowling', 'Books', 'Board game café', 'Museum']), price(rng, 180, 1500), 'Fun')
  }
  if (!workday && rng() < 0.3) tx(minute(rng, 18, 22), 'expense', pick(rng, ['Dinner out', 'Pizza', 'Sushi']), price(rng, 450, 1600), 'Eating out')
  if (rng() < 0.05) tx(minute(rng, 9, 19), 'expense', pick(rng, ['Pharmacy', 'Dentist']), price(rng, 150, 1200), 'Health')
  if (rng() < 0.07) tx(minute(rng, 9, 19), 'expense', pick(rng, ['Haircut', 'Post office', 'Dry cleaning', 'Gift']), price(rng, 90, 900), 'Other')
  if (rng() < 0.06) tx(minute(rng, 9, 18), 'income', pick(rng, ['Freelance project', 'Logo design', 'Website fix']), Math.round(between(rng, 20, 90)) * 100, 'Side work')
  if (day.endsWith('-12-24')) tx('18:00', 'income', 'Christmas present', 3000, 'Gifts')

  if (day.endsWith('-25')) {
    events.push({ at: `${day}T09:00`, kind: 'debt-change', name: DEMO_LOAN.name, amount: -DEMO_LOAN.monthly, note: 'monthly payment' })
  }
  const month = day.slice(0, 7)
  const previous = addDays(`${month}-01`, -1).slice(0, 7)
  for (const loan of [friendLoan(previous), friendLoan(month)]) {
    if (loan.lent === day) {
      events.push({ at: `${day}T${loan.lentAt}`, kind: 'debt-new', direction: 'lent', name: loan.name, amount: loan.amount, note: '' })
    }
    if (loan.back === day) {
      events.push({ at: `${day}T${loan.backAt}`, kind: 'debt-change', name: loan.name, amount: -loan.amount, note: loan.howBack })
    }
  }

  return events.sort((a, b) => a.at.localeCompare(b.at))
}

/** Every event after `after` up to and including `through` (local minutes). */
export function eventsBetween(after: string, through: string): DemoEvent[] {
  const events: DemoEvent[] = []
  for (let day = after.slice(0, 10); day <= through.slice(0, 10); day = addDays(day, 1)) {
    for (const event of eventsOfDay(day)) {
      if (event.at > after && event.at <= through) events.push(event)
    }
  }
  return events
}
