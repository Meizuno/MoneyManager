export default defineEventHandler(async (event) => {
  return deleteDebt(event, routeId(event, 'id', 'debt'))
})
