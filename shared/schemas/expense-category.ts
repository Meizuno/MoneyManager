import { z } from 'zod'

// Expense-category (a.k.a. "sales-split rule") request shapes, shared
// across client and server. Distinguished from IncomeCategory by the
// extra `percent` field — these rows describe how a user wants to
// split outgoing money across buckets, so each carries a target share.
//
// Wire URL is /api/sales-split/* (historical name); the model and
// table are named ExpenseCategory in Prisma. Don't rename the route.

const percentSchema = z.coerce.number()
  .refine(n => Number.isFinite(n) && n >= 0 && n <= 100, {
    message: 'Percent must be a number between 0 and 100'
  })

// The exact amount a month, used when the user plans by amounts (the plan's
// mode, shared/utils/plan.ts), or null. Null is matched first: z.coerce would
// turn it into 0, a real amount. The ceiling is what DECIMAL(10, 2) holds.
const amountSchema = z.union([
  z.null(),
  z.coerce.number().refine(n => Number.isFinite(n) && n >= 0 && n <= 99_999_999.99, {
    message: 'Amount must be a number between 0 and 99,999,999.99'
  })
])

export const createExpenseCategorySchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(100),
  // Default 10% so a brand-new rule shows up at the same size the old
  // handler used when the client omitted percent.
  percent: percentSchema.default(10),
  // Used when the user plans by amounts; `percent` when by shares.
  amount: amountSchema.default(null)
})
export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>

// Update — every field optional. The service rejects the empty
// object as 400 ("nothing to update").
export const updateExpenseCategorySchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(100).optional(),
  percent: percentSchema.optional(),
  amount: amountSchema.optional(),
  // true makes it the default (and the previous default stops being one);
  // false leaves the user with none.
  is_default: z.boolean().optional()
})
export type UpdateExpenseCategoryInput = z.infer<typeof updateExpenseCategorySchema>

// Wire shape — percent is a number here (Prisma's Decimal is
// serialized by the service before it leaves).
export type ExpenseCategory = {
  id: number
  label: string
  percent: number
  // What it plans each month when the user plans by amounts (null: none
  // yet); `percent` is what it plans when by shares.
  amount: number | null
  // "Other": every user's, last, never deleted; its plan is what the rest
  // leave (shared/utils/plan.ts).
  is_other: boolean
  color: string
  position: number
  // The category a new expense falls back to — see resolveCategoryScoped.
  is_default: boolean
  created_at: string
}

// How the user plans every expense category at once — PUT
// /api/sales-split/mode. Switching to amounts gives each category that has
// none yet what its share comes to of `income` (this month's, as the plan
// page shows it); its share stays, for switching back.
export const setPlanModeSchema = z.object({
  mode: z.enum(['percent', 'amount']),
  income: z.coerce.number().refine(n => Number.isFinite(n) && n >= 0, { message: 'Income must be a number of at least 0' }).default(0)
})
export type SetPlanModeInput = z.infer<typeof setPlanModeSchema>

// Reorder — the desired full ordering of category ids; the service assigns
// position = array index. Structural mutation (full-access only).
export const reorderExpenseCategoriesSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1)
})
export type ReorderExpenseCategoriesInput = z.infer<typeof reorderExpenseCategoriesSchema>
