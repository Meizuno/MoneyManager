export default defineEventHandler(async (event) => {
  return deleteDebtEntry(event, routeId(event, 'id', 'debt'), routeId(event, 'entryId', 'debt entry'))
})
