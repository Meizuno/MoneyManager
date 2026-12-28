import { updateDebtEntrySchema } from '#shared/schemas/debt'

export default defineEventHandler(async (event) => {
  const id = routeId(event, 'id', 'debt')
  const entryId = routeId(event, 'entryId', 'debt entry')
  const input = await readValidatedBody(event, updateDebtEntrySchema.parse)
  return updateDebtEntry(event, id, entryId, input)
})
