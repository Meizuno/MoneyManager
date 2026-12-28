import { updateDebtSchema } from '#shared/schemas/debt'

export default defineEventHandler(async (event) => {
  const id = routeId(event, 'id', 'debt')
  const input = await readValidatedBody(event, updateDebtSchema.parse)
  return updateDebt(event, id, input)
})
