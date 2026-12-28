import type { H3Event } from 'h3'
import { createError } from 'h3'
import type {
  CreateDebtEntryInput,
  CreateDebtInput,
  UpdateDebtEntryInput,
  UpdateDebtInput
} from '#shared/schemas/debt'
import { authorize } from '../utils/principal'
import {
  addDebtEntryScoped,
  createDebtScoped,
  deleteDebtEntryScoped,
  deleteDebtScoped,
  listDebtsScoped,
  updateDebtEntryScoped,
  updateDebtScoped
} from '../utils/debts'

// HTTP use-cases for debts. As with transactions: reading needs `read`,
// adding a debt or a change to one needs `add`, and correcting or deleting
// anything is full-access only (no scope argument → PATs are denied).

function assertSomething(input: object) {
  if (Object.values(input).every(v => v === undefined)) {
    throw createError({ statusCode: 400, statusMessage: 'Nothing to update' })
  }
}

export async function listDebts(event: H3Event) {
  const { userId } = await authorize(event, 'read')
  return listDebtsScoped(userId)
}

export async function createDebt(event: H3Event, input: CreateDebtInput) {
  const { userId } = await authorize(event, 'add')
  return createDebtScoped(userId, input)
}

export async function updateDebt(event: H3Event, id: number, input: UpdateDebtInput) {
  const { userId } = await authorize(event)
  assertSomething(input)
  return updateDebtScoped(userId, id, input)
}

export async function deleteDebt(event: H3Event, id: number) {
  const { userId } = await authorize(event)
  return deleteDebtScoped(userId, id)
}

export async function addDebtEntry(event: H3Event, debtId: number, input: CreateDebtEntryInput) {
  const { userId } = await authorize(event, 'add')
  return addDebtEntryScoped(userId, debtId, input)
}

export async function updateDebtEntry(event: H3Event, debtId: number, entryId: number, input: UpdateDebtEntryInput) {
  const { userId } = await authorize(event)
  assertSomething(input)
  return updateDebtEntryScoped(userId, debtId, entryId, input)
}

export async function deleteDebtEntry(event: H3Event, debtId: number, entryId: number) {
  const { userId } = await authorize(event)
  return deleteDebtEntryScoped(userId, debtId, entryId)
}
