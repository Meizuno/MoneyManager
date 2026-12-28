import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { PrismaClient } from '@prisma/client'
import type { Debt } from '../../../../shared/schemas/debt'
import { registerDebtTools } from '../../../../server/utils/mcp/debts'
import type { Principal } from '../../../../server/utils/scopes'

// As with transactions: a read PAT lists, an add PAT also adds debts and
// changes to them, and only full access corrects or deletes.
const { debts } = vi.hoisted(() => ({
  debts: {
    getDebtScoped: vi.fn(),
    addDebtEntryScoped: vi.fn()
  }
}))
vi.mock('../../../../server/utils/debts', () => ({
  listDebtsScoped: vi.fn(),
  createDebtScoped: vi.fn(),
  updateDebtScoped: vi.fn(),
  deleteDebtScoped: vi.fn(),
  updateDebtEntryScoped: vi.fn(),
  deleteDebtEntryScoped: vi.fn(),
  ...debts
}))

type Handler = (args: Record<string, unknown>) => Promise<unknown>
function register(principal: Principal) {
  const tools = new Map<string, Handler>()
  const server = { registerTool: (name: string, _def: unknown, handler: Handler) => { tools.set(name, handler) } } as unknown as McpServer
  registerDebtTools(server, {} as PrismaClient, principal)
  return tools
}
const names = (principal: Principal) => [...register(principal).keys()].sort()

describe('debt tool gating by scope', () => {
  it('a read PAT can list them', () => {
    expect(names({ userId: 'u', scopes: ['read'] })).toEqual(['list_debts'])
  })

  it('an add PAT adds debts and changes', () => {
    expect(names({ userId: 'u', scopes: ['add'] })).toEqual(['create_debt', 'update_debt_amount'])
  })

  it('full access gets all of them', () => {
    expect(names({ userId: 'u', scopes: 'all' })).toEqual([
      'create_debt', 'delete_debt', 'delete_debt_entry', 'list_debts', 'update_debt', 'update_debt_amount', 'update_debt_entry'
    ])
  })
})

describe('update_debt_amount', () => {
  const tool = register({ userId: 'u', scopes: ['add'] }).get('update_debt_amount')!
  beforeEach(() => {
    debts.getDebtScoped.mockReset().mockResolvedValue({ balance: 3000 } as Debt)
    debts.addDebtEntryScoped.mockReset().mockResolvedValue({})
  })

  it('records a signed change as it is', async () => {
    await tool({ id: 1, change: -500, date: '2026-12-01', note: ' cash ' })
    expect(debts.addDebtEntryScoped).toHaveBeenCalledWith('u', 1, { amount: -500, date: '2026-12-01', note: 'cash' })
  })

  it('turns a new balance into the change from the current one', async () => {
    await tool({ id: 1, balance: 1200.4, date: '2026-12-01' })
    expect(debts.addDebtEntryScoped).toHaveBeenCalledWith('u', 1, { amount: -1799.6, date: '2026-12-01', note: '' })
  })

  it('wants exactly one of change and balance, and a real change', async () => {
    await expect(tool({ id: 1, date: '2026-12-01' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(tool({ id: 1, change: 1, balance: 2, date: '2026-12-01' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(tool({ id: 1, balance: 3000, date: '2026-12-01' })).rejects.toMatchObject({ statusCode: 400 })
    expect(debts.addDebtEntryScoped).not.toHaveBeenCalled()
  })
})
