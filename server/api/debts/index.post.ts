import { createDebtSchema } from '#shared/schemas/debt'

export default defineEventHandler(async (event) => {
  const input = await readValidatedBody(event, createDebtSchema.parse)
  return createDebt(event, input)
})
