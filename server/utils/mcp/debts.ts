import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod/v3'
import {
  addDebtEntryScoped,
  createDebtScoped,
  deleteDebtEntryScoped,
  deleteDebtScoped,
  getDebtScoped,
  listDebtsScoped,
  updateDebtEntryScoped,
  updateDebtScoped
} from '../debts'
import { DomainError, Forbidden } from '../errors'
import { scheduleToday } from '../recurring'
import { requireScope, type Principal, type Scope } from '../scopes'
import { optStr, toJson } from './helpers'

// MCP tools for debts: money the user lent (owed to them) or borrowed (they
// owe). Debts are kept apart from transactions and the budget. All
// persistence goes through ../debts, the same as the HTTP API.
//
// Scope gating mirrors transactions: listing needs `read`; adding a debt or
// a change to one needs `add`; correcting or deleting is full-access only.
export function registerDebtTools(server: McpServer, _db: PrismaClient, principal: Principal) {
  const userId = principal.userId
  const can = (scope?: Scope) => requireScope(principal, scope)
  const guard = (scope?: Scope) => { if (!requireScope(principal, scope)) throw new Forbidden() }
  const date = z.string().optional().describe('(optional) YYYY-MM-DD; today when omitted.')

  if (can('read')) {
    server.registerTool(
      'list_debts',
      {
        description: `Return the user's debts. These are separate from transactions: they do not count as income or expense.
Each has id, direction ('lent': someone owes the user; 'borrowed': the user owes someone), name (who, or what for), currency (null means CZK), balance (what is owed now, the sum of the entries), settled (balance is 0), updated (date of the latest change) and entries: the history, newest first, each {id, date, amount, note} where a positive amount grew the debt and a negative one paid part of it back. No parameters required.`,
        inputSchema: z.object({})
      },
      async () => {
        guard('read')
        return toJson(await listDebtsScoped(userId))
      }
    )
  }

  if (can('add')) {
    server.registerTool(
      'create_debt',
      {
        description: `Record a new debt. It does not create a transaction.
Required: direction ('lent' when the user lent money and is owed it; 'borrowed' when the user borrowed and owes it), name (who, or what for), amount (positive). Optional: date (YYYY-MM-DD, today when omitted), note, currency (3-letter ISO code, CZK when omitted).`,
        inputSchema: z.object({
          direction: z.enum(['lent', 'borrowed']).describe("(required) 'lent' or 'borrowed'."),
          name: z.string().describe('(required) Who it is with, or what it is for.'),
          amount: z.number().positive().describe('(required) The amount lent or borrowed, positive.'),
          date,
          note: optStr.describe('(optional) A note.'),
          currency: optStr.describe('(optional) 3-letter ISO currency code; CZK when omitted.')
        })
      },
      async ({ direction, name, amount, date, note, currency }) => {
        guard('add')
        return toJson(await createDebtScoped(userId, {
          direction,
          name: name.trim(),
          amount,
          date: date || scheduleToday(),
          note: note?.trim() ?? '',
          currency: currency ?? null
        }))
      }
    )

    server.registerTool(
      'update_debt_amount',
      {
        description: `Record a change to a debt's amount, kept in its history with a date and a note. Give exactly one of:
- change: signed; positive when more was lent or borrowed, negative when some was paid back (-2000 for 2 000 paid back);
- balance: the new amount owed; the change from the current balance is recorded (0 settles it).
Required: id and change or balance. Optional: date (YYYY-MM-DD, today when omitted), note.`,
        inputSchema: z.object({
          id: z.number().int().describe('(required) ID of the debt.'),
          change: z.number().optional().describe('(optional) Signed change of the amount.'),
          balance: z.number().optional().describe('(optional) The new amount owed.'),
          date,
          note: optStr.describe('(optional) A note, e.g. "paid back in cash".')
        })
      },
      async ({ id, change, balance, date, note }) => {
        guard('add')
        if ((change === undefined) === (balance === undefined)) {
          throw new DomainError(400, 'Invalid change', 'Give exactly one of change or balance')
        }
        const amount = change ?? Math.round((balance! - (await getDebtScoped(userId, id)).balance) * 100) / 100
        if (amount === 0) throw new DomainError(400, 'Invalid change', 'The debt already has that balance')
        return toJson(await addDebtEntryScoped(userId, id, {
          amount,
          date: date || scheduleToday(),
          note: note?.trim() ?? ''
        }))
      }
    )
  }

  if (!can()) return

  server.registerTool(
    'update_debt',
    {
      description: `Change a debt's name, direction or currency. To change the amount use update_debt_amount. Required: id and at least one of name, direction, currency.`,
      inputSchema: z.object({
        id: z.number().int().describe('(required) ID of the debt.'),
        name: optStr.describe('(optional) New name.'),
        direction: z.enum(['lent', 'borrowed']).optional().describe("(optional) 'lent' or 'borrowed'."),
        currency: optStr.describe('(optional) New 3-letter currency code.')
      })
    },
    async ({ id, name, direction, currency }) => {
      guard()
      return toJson(await updateDebtScoped(userId, id, { name: name?.trim(), direction, currency }))
    }
  )

  server.registerTool(
    'update_debt_entry',
    {
      description: `Correct one entry in a debt's history: its signed amount, date or note. Required: id (the debt), entry_id and at least one of amount, date, note.`,
      inputSchema: z.object({
        id: z.number().int().describe('(required) ID of the debt.'),
        entry_id: z.number().int().describe('(required) ID of the entry.'),
        amount: z.number().optional().describe('(optional) New signed amount, not zero.'),
        date: optStr.describe('(optional) New date, YYYY-MM-DD.'),
        note: z.string().optional().describe('(optional) New note; an empty string clears it.')
      })
    },
    async ({ id, entry_id, amount, date, note }) => {
      guard()
      if (amount === 0) throw new DomainError(400, 'Invalid change', 'The amount cannot be zero')
      return toJson(await updateDebtEntryScoped(userId, id, entry_id, { amount, date, note: note?.trim() }))
    }
  )

  server.registerTool(
    'delete_debt_entry',
    {
      description: 'Delete one entry from a debt\'s history; the balance changes with it. The last entry cannot be deleted: delete the debt instead. Required: id (the debt), entry_id.',
      inputSchema: z.object({
        id: z.number().int().describe('(required) ID of the debt.'),
        entry_id: z.number().int().describe('(required) ID of the entry.')
      })
    },
    async ({ id, entry_id }) => {
      guard()
      return toJson(await deleteDebtEntryScoped(userId, id, entry_id))
    }
  )

  server.registerTool(
    'delete_debt',
    {
      description: 'Delete a debt and its whole history. A settled debt can simply be kept. Required: id.',
      inputSchema: z.object({
        id: z.number().int().describe('(required) ID of the debt.')
      })
    },
    async ({ id }) => {
      guard()
      return toJson(await deleteDebtScoped(userId, id))
    }
  )
}
