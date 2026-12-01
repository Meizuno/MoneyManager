import type { Prisma } from '@prisma/client'
import type {
  CreateExpenseCategoryInput,
  ExpenseCategory,
  UpdateExpenseCategoryInput
} from '#shared/schemas/expense-category'
import { getPrisma } from './db'
import { CategoryInUse, ExpenseCategoryNotFound, OtherCategoryFixed } from './errors'
import { nextColor } from './salesSplitColors'

// Single home for expense-category (sales-split rule) data-access.
// Mirrors income-categories — the user_id scope and auto-assigned
// colour/position live here exactly once.

type DbRow = {
  id: number
  label: string
  percent: Prisma.Decimal
  amount: Prisma.Decimal | null
  color: string
  position: number
  is_default: boolean
  is_other: boolean
  created_at: Date
}

// Convert a DB row to the wire shape — Decimal → Number for the
// percent and amount fields (Prisma's Decimal is a runtime object).
function toExpenseCategory(row: DbRow): ExpenseCategory {
  return {
    id: row.id,
    label: row.label,
    percent: Number(row.percent),
    amount: row.amount == null ? null : Number(row.amount),
    color: row.color,
    position: row.position,
    is_default: row.is_default,
    is_other: row.is_other ?? false,
    created_at: row.created_at.toISOString()
  }
}

// "Other" last, whatever the positions say: it is where the plan's rest goes.
const ORDER = [{ is_other: 'asc' as const }, { position: 'asc' as const }, { id: 'asc' as const }]

export async function listExpenseCategoriesScoped(viewerId: string): Promise<ExpenseCategory[]> {
  const db = getPrisma()
  let rows = await db.expenseCategory.findMany({ where: { user_id: viewerId }, orderBy: ORDER })
  // Every user has an "Other"; one that has none yet (a new user, or one
  // from before) gets it on this read. Two reads at once both try, and the
  // partial unique index (migration 0011) lets one of them in.
  if (!rows.some(r => r.is_other)) {
    await db.expenseCategory.createMany({
      data: [{ user_id: viewerId, label: 'Other', percent: 0, color: 'slate', position: 0, is_other: true }],
      skipDuplicates: true
    })
    rows = await db.expenseCategory.findMany({ where: { user_id: viewerId }, orderBy: ORDER })
  }
  return rows.map(toExpenseCategory)
}

// Whether `id` is the viewer's "Other" — refused where Other is fixed.
async function isOther(viewerId: string, id: number): Promise<boolean> {
  const row = await getPrisma().expenseCategory.findFirst({ where: { id, user_id: viewerId }, select: { is_other: true } })
  return row?.is_other === true
}

// Apply a new ordering: position = index in `ids`. Each update is scoped by
// user_id, so foreign ids silently no-op (count 0) and can't reorder another
// user's rows. Wrapped in a transaction so the list is never half-reordered.
export async function reorderExpenseCategoriesScoped(viewerId: string, ids: number[]): Promise<ExpenseCategory[]> {
  const db = getPrisma()
  await db.$transaction(
    ids.map((id, index) =>
      db.expenseCategory.updateMany({ where: { id, user_id: viewerId }, data: { position: index } })
    )
  )
  return listExpenseCategoriesScoped(viewerId)
}

// Scoped existence check used by the transaction layer to validate a
// supplied category id before writing. Returns true only when a row with
// this id belongs to the viewer — the user_id filter keeps a stranger's
// id from validating against this user's transactions. Caller owns the
// "0 = uncategorised" sentinel; this is a pure row-exists probe.
export async function expenseCategoryExists(viewerId: string, id: number): Promise<boolean> {
  const row = await getPrisma().expenseCategory.findFirst({
    where: { id, user_id: viewerId },
    select: { id: true }
  })
  return row !== null
}

// The viewer's default expense category: the one marked, else "Other". What a
// new expense falls back to when nothing of its name came before.
export async function defaultExpenseCategory(viewerId: string): Promise<number | null> {
  const row = await getPrisma().expenseCategory.findFirst({
    where: { user_id: viewerId, is_default: true },
    select: { id: true }
  })
  if (row) return row.id
  // None marked: "Other", which every user has (made here if not yet).
  const other = (await listExpenseCategoriesScoped(viewerId)).find(c => c.is_other)
  return other?.id ?? null
}

// id → label map for the viewer's expense categories. Used by the
// transaction reads to resolve the stored category id into its label
// (there is no Prisma relation between the row's `category` int and the
// category tables, so the join is done in application code).
export async function expenseCategoryLabels(viewerId: string): Promise<Map<number, string>> {
  const rows = await getPrisma().expenseCategory.findMany({
    where: { user_id: viewerId },
    select: { id: true, label: true }
  })
  return new Map(rows.map(r => [r.id, r.label]))
}

export async function createExpenseCategoryScoped(
  viewerId: string,
  input: CreateExpenseCategoryInput
): Promise<ExpenseCategory> {
  const db = getPrisma()
  const count = await db.expenseCategory.count({ where: { user_id: viewerId } })
  const row = await db.expenseCategory.create({
    data: {
      user_id: viewerId,
      label: input.label,
      percent: input.percent,
      amount: input.amount,
      color: nextColor(count),
      position: count
    }
  })
  return toExpenseCategory(row)
}

export async function updateExpenseCategoryScoped(
  viewerId: string,
  id: number,
  input: UpdateExpenseCategoryInput
): Promise<ExpenseCategory> {
  // Spread the validated input directly — every key is a real column,
  // and absence already means "leave unchanged" because zod kept
  // `.optional()` on each field.
  const data: Prisma.ExpenseCategoryUpdateInput = {
    ...(input.label !== undefined ? { label: input.label } : {}),
    ...(input.percent !== undefined ? { percent: input.percent } : {}),
    ...(input.amount !== undefined ? { amount: input.amount } : {}),
    ...(input.is_default !== undefined ? { is_default: input.is_default } : {})
  }
  const db = getPrisma()
  // Other's share is what the rest leave; its amount is its own to set.
  if (input.percent !== undefined && (await isOther(viewerId, id))) {
    throw new OtherCategoryFixed('plan')
  }
  // Becoming the default takes the mark off whichever category had it, in
  // the same transaction, so a user never has two. Ownership is checked
  // first: a stranger's id must not clear this user's default on its way
  // to a 404.
  if (input.is_default === true) {
    if (!(await expenseCategoryExists(viewerId, id))) throw new ExpenseCategoryNotFound(id)
    await db.$transaction([
      db.expenseCategory.updateMany({
        where: { user_id: viewerId, is_default: true, NOT: { id } },
        data: { is_default: false }
      }),
      db.expenseCategory.updateMany({ where: { id, user_id: viewerId }, data })
    ])
  }
  else {
    const { count } = await db.expenseCategory.updateMany({
      where: { id, user_id: viewerId },
      data
    })
    if (count === 0) throw new ExpenseCategoryNotFound(id)
  }
  const row = await db.expenseCategory.findUniqueOrThrow({ where: { id } })
  return toExpenseCategory(row)
}

export async function deleteExpenseCategoryScoped(
  viewerId: string,
  id: number
): Promise<{ deleted: number }> {
  const db = getPrisma()
  if (await isOther(viewerId, id)) throw new OtherCategoryFixed('delete')
  // Refuse to delete a category still referenced by expense transactions —
  // category reads are strict, so orphaning a reference would break them.
  // A recurring expense counts too: its next occurrence would be written
  // under a category that is gone.
  const [inUse, recurring] = await Promise.all([
    db.expense.count({ where: { user_id: viewerId, category: id } }),
    db.recurringTransaction.count({ where: { user_id: viewerId, type: 'expense', category: id } })
  ])
  if (inUse > 0 || recurring > 0) throw new CategoryInUse(id, inUse, recurring)
  const { count } = await db.expenseCategory.deleteMany({
    where: { id, user_id: viewerId }
  })
  if (count === 0) throw new ExpenseCategoryNotFound(id)
  return { deleted: id }
}
