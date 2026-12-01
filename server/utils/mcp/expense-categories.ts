import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod/v3'
import {
  createExpenseCategoryScoped,
  deleteExpenseCategoryScoped,
  listExpenseCategoriesScoped,
  updateExpenseCategoryScoped
} from '../expense-categories'
import { Forbidden } from '../errors'
import { requireScope, type Principal, type Scope } from '../scopes'
import { allocation, plannedAmount } from '#shared/utils/plan'
import { addMonths, firstDayOf } from '#shared/utils/months'
import { toJson, optStr } from './helpers'

// A category's plan, said once for every tool that takes or shows one.
const PLAN = 'A category plans either a share of the month\'s income (percent, 0–100) or, when amount is set, that exact amount each month (rent, a loan, a subscription); amount null means it plans its percent. A share is of the whole income; exact amounts come out of what is left.'
const amountArg = z.number().min(0).max(99_999_999.99).nullable()

// MCP tools for expense categories (a.k.a. sales-split rules). All
// persistence flows through ../expense-categories so the user_id
// scope, auto-colour assignment, and typed ExpenseCategoryNotFound
// exist in one place.
//
// Scope gating (shared requireScope, two layers): the read tools are
// advertised when the principal holds `read`; every category MUTATION
// is structural and therefore full-access only — no PAT scope grants it,
// so a token never sees add/update/remove, and execute() re-asserts it.
export function registerExpenseCategoryTools(server: McpServer, db: PrismaClient, principal: Principal) {
  const userId = principal.userId
  const can = (scope?: Scope) => requireScope(principal, scope)
  const guard = (scope?: Scope) => { if (!requireScope(principal, scope)) throw new Forbidden() }

  if (can('read')) {
    server.registerTool(
      'get_expense_categories',
      {
        description: `Return all expense categories for the current user. Each category has id, label, percent, amount, color, and is_default (the one a new expense falls back to when created without a category). ${PLAN} Use the id as transaction.category when creating or filtering expense transactions. No parameters required.`,
        inputSchema: z.object({})
      },
      async () => {
        guard('read')
        const categories = await listExpenseCategoriesScoped(userId)
        return toJson(categories)
      }
    )

    server.registerTool(
      'get_expense_category_preview',
      {
        description: `Show how one month's income is split by the budget plan: what each expense category plans out of it, and what is left. ${PLAN} Returns month, totalIncome, totalPlanned, totalFixed (the exact amounts), sharePercent (the shares added up), plannedPercent (what is planned, as a percent of the income; null with no income), unallocatedAmount (negative when the plan is more than the income), and per category id, label, percent, fixed (true for an exact amount) and planned. Optional: month (YYYY-MM), default the current one.`,
        inputSchema: z.object({
          month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe('(optional) The month, YYYY-MM. Omit for the current month.')
        })
      },
      async ({ month }) => {
        guard('read')
        // Cross-resource aggregation (incomes × categories). No HTTP
        // analog and no other caller, so kept inline rather than
        // forcing a dedicated service. A month's income, as the plan
        // page reads it: an exact amount is planned per month, so the
        // income it is set against has to be one month's too.
        const of = month ?? new Date().toISOString().slice(0, 7)
        const [incomes, categories] = await Promise.all([
          db.income.findMany({
            where: {
              user_id: userId,
              date: { gte: new Date(`${firstDayOf(of)}T00:00:00Z`), lt: new Date(`${firstDayOf(addMonths(of, 1))}T00:00:00Z`) }
            }
          }),
          db.expenseCategory.findMany({ where: { user_id: userId }, orderBy: [{ position: 'asc' }, { id: 'asc' }] })
        ])
        const totalIncome = incomes.reduce((sum, i) => sum + Math.abs(Number(i.amount)), 0)
        // Prisma's Decimals as numbers, for the plan's arithmetic.
        const plans = categories.map(c => ({
          percent: Number(c.percent),
          amount: c.amount === null ? null : Number(c.amount)
        }))
        const plan = allocation(plans, totalIncome)
        return toJson({
          month: of,
          totalIncome,
          totalPlanned: plan.planned,
          totalFixed: plan.fixed,
          sharePercent: plan.sharePercent,
          plannedPercent: plan.percent,
          unallocatedAmount: plan.unallocated,
          categories: categories.map((c, i) => ({
            id: c.id,
            label: c.label,
            percent: Number(c.percent),
            fixed: c.amount !== null,
            planned: plannedAmount(plans[i]!, totalIncome)
          }))
        })
      }
    )
  }

  // Category mutations are full-access only — never advertised to a PAT.
  if (!can()) return

  server.registerTool(
    'add_expense_category',
    {
      description: `Create a new expense category. Color is assigned automatically based on position.
Required: label, percent. Optional: amount.
${PLAN}
The returned id is used as transaction.category when creating expense transactions.`,
      inputSchema: z.object({
        label: z.string().describe('(required) Category name, e.g. Taxes, Savings, Rent, Food.'),
        percent: z.number().min(0).max(100).describe('(required) Percentage of income to allocate to this category (0–100). Kept even when amount is set, for switching back.'),
        amount: amountArg.optional().describe('(optional) An exact amount to plan each month instead of the share, in the user\'s currency. Omit or null for a share.')
      })
    },
    async ({ label, percent, amount }) => {
      guard()
      const category = await createExpenseCategoryScoped(userId, { label, percent, amount: amount ?? null })
      return toJson(category)
    }
  )

  server.registerTool(
    'update_expense_category',
    {
      description: `Update an expense category by its id.
Required: id.
Optional: label, percent, amount — only provided fields are updated, the rest stay unchanged.
${PLAN}`,
      inputSchema: z.object({
        id: z.number().int().describe('(required) ID of the expense category to update.'),
        label: optStr.describe('(optional) New category name. Omit or pass empty string to leave unchanged.'),
        percent: z.number().min(0).max(100).optional().describe('(optional) New allocation percentage (0–100).'),
        amount: amountArg.optional().describe('(optional) An exact amount to plan each month instead of the share; null makes it a share again. Omit to leave unchanged.')
      })
    },
    async ({ id, label, percent, amount }) => {
      guard()
      const category = await updateExpenseCategoryScoped(userId, id, { label, percent, amount })
      return toJson(category)
    }
  )

  server.registerTool(
    'remove_expense_category',
    {
      description: 'Delete an expense category by its id. Required: id.',
      inputSchema: z.object({
        id: z.number().int().describe('(required) ID of the expense category to delete.')
      })
    },
    async ({ id }) => {
      guard()
      const result = await deleteExpenseCategoryScoped(userId, id)
      return toJson(result)
    }
  )
}
