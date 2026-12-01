import type { Prisma } from '@prisma/client'
import type {
  CreateIncomeCategoryInput,
  IncomeCategory
} from '#shared/schemas/income-category'
import { getPrisma } from './db'
import { CategoryInUse, IncomeCategoryNotFound, OtherCategoryFixed } from './errors'
import { nextColor } from './salesSplitColors'

// Single home for income-category data-access. The user_id scope, the
// auto-colour/position assignment, and the atomic scoped CRUD live
// here exactly once so every caller shares one source of truth.

// Convert a DB row into the wire shape (Date → ISO string).
function toIncomeCategory(row: {
  id: number
  label: string
  color: string
  position: number
  is_default: boolean
  is_other?: boolean
  created_at: Date
}): IncomeCategory {
  return {
    id: row.id,
    label: row.label,
    color: row.color,
    position: row.position,
    is_default: row.is_default,
    is_other: row.is_other ?? false,
    created_at: row.created_at.toISOString()
  }
}

// "Other" last, whatever the positions say.
const ORDER = [{ is_other: 'asc' as const }, { position: 'asc' as const }, { id: 'asc' as const }]

export async function listIncomeCategoriesScoped(viewerId: string): Promise<IncomeCategory[]> {
  const db = getPrisma()
  let rows = await db.incomeCategory.findMany({ where: { user_id: viewerId }, orderBy: ORDER })
  // Every user has an "Other" — see listExpenseCategoriesScoped.
  if (!rows.some(r => r.is_other)) {
    await db.incomeCategory.createMany({
      data: [{ user_id: viewerId, label: 'Other', color: 'slate', position: 0, is_other: true }],
      skipDuplicates: true
    })
    rows = await db.incomeCategory.findMany({ where: { user_id: viewerId }, orderBy: ORDER })
  }
  return rows.map(toIncomeCategory)
}

// Apply a new ordering: position = index in `ids`. Each update is scoped by
// user_id, so foreign ids silently no-op. Wrapped in a transaction so the
// list is never half-reordered.
export async function reorderIncomeCategoriesScoped(viewerId: string, ids: number[]): Promise<IncomeCategory[]> {
  const db = getPrisma()
  await db.$transaction(
    ids.map((id, index) =>
      db.incomeCategory.updateMany({ where: { id, user_id: viewerId }, data: { position: index } })
    )
  )
  return listIncomeCategoriesScoped(viewerId)
}

// Scoped existence check used by the transaction layer to validate a
// supplied category id before writing. Mirrors expenseCategoryExists —
// the user_id filter keeps a stranger's id from validating against this
// user's transactions. Caller owns the "0 = uncategorised" sentinel.
export async function incomeCategoryExists(viewerId: string, id: number): Promise<boolean> {
  const row = await getPrisma().incomeCategory.findFirst({
    where: { id, user_id: viewerId },
    select: { id: true }
  })
  return row !== null
}

// The viewer's default income category: the one marked, else "Other". What a
// new income falls back to when nothing of its name came before.
export async function defaultIncomeCategory(viewerId: string): Promise<number | null> {
  const row = await getPrisma().incomeCategory.findFirst({
    where: { user_id: viewerId, is_default: true },
    select: { id: true }
  })
  if (row) return row.id
  // None marked: "Other", which every user has (made here if not yet).
  const other = (await listIncomeCategoriesScoped(viewerId)).find(c => c.is_other)
  return other?.id ?? null
}

// id → label map for the viewer's income categories. Mirrors
// expenseCategoryLabels — used by the transaction reads to resolve the
// stored category id into its label (no Prisma relation exists, so the
// join lives in application code).
export async function incomeCategoryLabels(viewerId: string): Promise<Map<number, string>> {
  const rows = await getPrisma().incomeCategory.findMany({
    where: { user_id: viewerId },
    select: { id: true, label: true }
  })
  return new Map(rows.map(r => [r.id, r.label]))
}

// Append a new category to the end of the user's list, picking the
// next palette colour. Position is intentionally the current count so
// the new entry shows up after every existing one.
export async function createIncomeCategoryScoped(
  viewerId: string,
  input: CreateIncomeCategoryInput
): Promise<IncomeCategory> {
  const db = getPrisma()
  const count = await db.incomeCategory.count({ where: { user_id: viewerId } })
  const row = await db.incomeCategory.create({
    data: {
      user_id: viewerId,
      label: input.label,
      color: nextColor(count),
      position: count
    }
  })
  return toIncomeCategory(row)
}

// Atomic scoped update: the user_id filter rides in the where clause
// so a stranger holding an id can't modify another user's category.
// `data` must contain at least one field — empty updates are a 400
// from the service.
//
// Becoming the default takes the mark off whichever category had it, in
// the same transaction, so a user never has two. Ownership is checked
// first: a stranger's id must not clear this user's default on its way to
// a 404.
export async function updateIncomeCategoryScoped(
  viewerId: string,
  id: number,
  data: Prisma.IncomeCategoryUpdateInput
): Promise<IncomeCategory> {
  const db = getPrisma()
  if (data.is_default === true) {
    if (!(await incomeCategoryExists(viewerId, id))) throw new IncomeCategoryNotFound(id)
    await db.$transaction([
      db.incomeCategory.updateMany({
        where: { user_id: viewerId, is_default: true, NOT: { id } },
        data: { is_default: false }
      }),
      db.incomeCategory.updateMany({ where: { id, user_id: viewerId }, data })
    ])
  }
  else {
    const { count } = await db.incomeCategory.updateMany({
      where: { id, user_id: viewerId },
      data
    })
    if (count === 0) throw new IncomeCategoryNotFound(id)
  }
  // updateMany returns a count, not the row; one extra read for the
  // fresh projection. Same trade the old handler made.
  const row = await db.incomeCategory.findUniqueOrThrow({ where: { id } })
  return toIncomeCategory(row)
}

// Atomic scoped delete. `count === 0` is the not-found signal. Refuses
// to delete while income transactions still reference the category —
// strict reads can't tolerate an orphaned reference.
export async function deleteIncomeCategoryScoped(
  viewerId: string,
  id: number
): Promise<{ deleted: number }> {
  const db = getPrisma()
  const other = await db.incomeCategory.findFirst({ where: { id, user_id: viewerId }, select: { is_other: true } })
  if (other?.is_other) throw new OtherCategoryFixed('delete')
  // A recurring income counts too: its next occurrence would be written
  // under a category that is gone.
  const [inUse, recurring] = await Promise.all([
    db.income.count({ where: { user_id: viewerId, category: id } }),
    db.recurringTransaction.count({ where: { user_id: viewerId, type: 'income', category: id } })
  ])
  if (inUse > 0 || recurring > 0) throw new CategoryInUse(id, inUse, recurring)
  const { count } = await db.incomeCategory.deleteMany({
    where: { id, user_id: viewerId }
  })
  if (count === 0) throw new IncomeCategoryNotFound(id)
  return { deleted: id }
}
