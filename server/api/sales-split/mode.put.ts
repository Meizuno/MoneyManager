import { setPlanModeSchema } from '#shared/schemas/expense-category'

// PUT /api/sales-split/mode — plan every expense category by shares of the
// income or by exact amounts. Static path, so it wins over [id].put.ts.
// Returns the rules and the mode, in the GET's envelope.
export default defineEventHandler(async (event) => {
  const { mode, income } = await readValidatedBody(event, setPlanModeSchema.parse)
  return setPlanMode(event, mode, income)
})
