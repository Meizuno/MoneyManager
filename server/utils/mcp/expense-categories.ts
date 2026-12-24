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
import { allocation, plannedAmounts } from '#shared/utils/plan'
import { planModeScoped, setPlanModeScoped } from '../budget-plan'
import { addMonths, firstDayOf } from '#shared/utils/months'
import { toJson, optStr } from './helpers'

// A category's plan, said once for every tool that takes or shows one.
const PLAN = 'The user plans every category the same way (planMode): by shares, each its percent of the month\'s income, or by amounts, each its exact amount a month (rent, a loan). Every user has one category marked is_other, "Other": always there, last, never deleted; by shares it takes what the rest leave of 100% (its percent cannot be set), by amounts it has an amount like any other, and with none (null) it takes what the rest leave of the income, never below 0. A new expense with no category and no history goes to the default category, else to Other.'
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
        description: `Return all expense categories for the current user. Returns planMode and categories; each has id, label, percent, amount, is_other, color, and is_default (the one a new expense falls back to when created without a category). ${PLAN} Use the id as transaction.category when creating or filtering expense transactions. No parameters required.`,
        inputSchema: z.object({})
      },
      async () => {
        guard('read')
        const [categories, planMode] = await Promise.all([listExpenseCategoriesScoped(userId), planModeScoped(userId)])
        return toJson({ planMode, categories })
      }
    )

    server.registerTool(
      'get_expense_category_preview',
      {
        description: `Show how one month's income is split by the budget plan: what each expense category plans out of it, and what is left. ${PLAN} Returns month, planMode, totalIncome, totalPlanned, plannedPercent (what is planned, as a percent of the income; null with no income), unallocatedAmount (negative when the plan is more than the income), and per category id, label, is_other, percent (Other's is what the rest leave), amount and planned. Optional: month (YYYY-MM), default the current one.`,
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
          listExpenseCategoriesScoped(userId)
        ])
        const planMode = await planModeScoped(userId)
        const totalIncome = incomes.reduce((sum, i) => sum + Math.abs(Number(i.amount)), 0)
        const plan = allocation(categories, totalIncome, planMode)
        const planned = plannedAmounts(categories, totalIncome, planMode)
        return toJson({
          month: of,
          planMode,
          totalIncome,
          totalPlanned: plan.planned,
          plannedPercent: plan.percent,
          unallocatedAmount: plan.unallocated,
          categories: categories.map((c, i) => ({
            id: c.id,
            label: c.label,
            is_other: c.is_other,
            percent: c.is_other ? Math.max(0, 100 - categories.filter(o => !o.is_other).reduce((s, o) => s + o.percent, 0)) : c.percent,
            amount: c.amount,
            planned: planned[i]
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
        amount: amountArg.optional().describe('(optional) Its exact amount a month, in the user\'s currency, used when planMode is amount.')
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
        amount: amountArg.optional().describe('(optional) New amount a month, used when planMode is amount. Omit to leave unchanged.')
      })
    },
    async ({ id, label, percent, amount }) => {
      guard()
      const category = await updateExpenseCategoryScoped(userId, id, { label, percent, amount })
      return toJson(category)
    }
  )

  server.registerTool(
    'set_budget_plan_mode',
    {
      description: `Plan every expense category by shares of the income (percent) or by exact amounts (amount). ${PLAN}
Switching to amount gives each category without an amount what its share comes to of the income passed (this month's, normally); shares and amounts are both kept, so switching back loses nothing.
Required: mode. Optional: income.`,
      inputSchema: z.object({
        mode: z.enum(['percent', 'amount']).describe('(required) percent or amount.'),
        income: z.number().min(0).optional().describe('(optional) The month\'s income the starting amounts are worked out from. Default 0.')
      })
    },
    async ({ mode, income }) => {
      guard()
      await setPlanModeScoped(userId, mode, income ?? 0)
      return toJson({ planMode: mode, categories: await listExpenseCategoriesScoped(userId) })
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
