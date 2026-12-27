// The signed-in account, for the app's header and the session check on open.
export default defineEventHandler(async (event) => {
  const user = await requireAuthUser(event)
  const account = await accountById(user.id)
  if (!account) throw new Unauthorized()
  return { user: { id: account.id, email: account.email, name: account.name || null, picture: account.picture || null } }
})
