export default defineEventHandler(async (event) => {
  const [rules, mode] = await Promise.all([listExpenseCategories(event), readPlanMode(event)])
  return { rules, mode }
})
