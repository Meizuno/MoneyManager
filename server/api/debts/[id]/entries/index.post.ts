import { createDebtEntrySchema } from '#shared/schemas/debt'

export default defineEventHandler(async (event) => {
  const id = routeId(event, 'id', 'debt')
  const input = await readValidatedBody(event, createDebtEntrySchema.parse)
  return addDebtEntry(event, id, input)
})
