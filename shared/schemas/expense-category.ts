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

// An exact amount a month instead of a share, or null for a share. Null is
// matched first: z.coerce would turn it into 0, a real (if odd) amount.
// The ceiling is what DECIMAL(10, 2) holds.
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
  // Set: the category plans this much each month and `percent` waits.
  amount: amountSchema.default(null)
})
export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>

// Update — every field optional. The service rejects the empty
// object as 400 ("nothing to update").
export const updateExpenseCategorySchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(100).optional(),
  percent: percentSchema.optional(),
  // A number makes it an exact amount; null makes it a share again.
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
  // The exact amount it plans each month, or null when it plans `percent`
  // of the income.
  amount: number | null
  color: string
  position: number
  // The category a new expense falls back to — see resolveCategoryScoped.
  is_default: boolean
  created_at: string
}

// Reorder — the desired full ordering of category ids; the service assigns
// position = array index. Structural mutation (full-access only).
export const reorderExpenseCategoriesSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1)
})
export type ReorderExpenseCategoriesInput = z.infer<typeof reorderExpenseCategoriesSchema>
