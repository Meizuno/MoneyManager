import type { H3Event } from 'h3'
import { createError } from 'h3'
import type {
  CreateExpenseCategoryInput,
  UpdateExpenseCategoryInput
} from '#shared/schemas/expense-category'
import type { PlanMode } from '#shared/utils/plan'
import { planModeScoped, setPlanModeScoped } from '../utils/budget-plan'
import { authorize } from '../utils/principal'
import {
  createExpenseCategoryScoped,
  deleteExpenseCategoryScoped,
  listExpenseCategoriesScoped,
  reorderExpenseCategoriesScoped,
  updateExpenseCategoryScoped
} from '../utils/expense-categories'

// HTTP use-cases for the ExpenseCategory (sales-split rule) resource.
// Listing is a `read` scope; every mutation is structural and therefore
// full-access only (no scope argument → PATs are denied by default).

export async function listExpenseCategories(event: H3Event) {
  const { userId } = await authorize(event, 'read')
  return listExpenseCategoriesScoped(userId)
}

export async function createExpenseCategory(event: H3Event, input: CreateExpenseCategoryInput) {
  const { userId } = await authorize(event)
  return createExpenseCategoryScoped(userId, input)
}

export async function updateExpenseCategory(event: H3Event, id: number, input: UpdateExpenseCategoryInput) {
  const { userId } = await authorize(event)
  // PUT with no updatable fields is a client mistake — surface as 400.
  if (Object.keys(input).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Nothing to update' })
  }
  return updateExpenseCategoryScoped(userId, id, input)
}

export async function deleteExpenseCategory(event: H3Event, id: number) {
  const { userId } = await authorize(event)
  return deleteExpenseCategoryScoped(userId, id)
}

export async function reorderExpenseCategories(event: H3Event, ids: number[]) {
  const { userId } = await authorize(event)
  return reorderExpenseCategoriesScoped(userId, ids)
}

// How every expense category is planned: shares or amounts. Read with the
// categories (`read`); changing it is structural, full-access only.
export async function readPlanMode(event: H3Event): Promise<PlanMode> {
  const { userId } = await authorize(event, 'read')
  return planModeScoped(userId)
}

export async function setPlanMode(event: H3Event, mode: PlanMode, income: number) {
  const { userId } = await authorize(event)
  await setPlanModeScoped(userId, mode, income)
  return { rules: await listExpenseCategoriesScoped(userId), mode }
}
