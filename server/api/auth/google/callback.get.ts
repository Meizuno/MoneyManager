import { timingSafeEqual } from 'node:crypto'
import { deleteCookie, getCookie, getQuery, sendRedirect } from 'h3'

const STATE_COOKIE = 'mm_oauth_state'

// Back from Google. Always lands in the app: home signed in, or the sign-in
// page with `?error=` — auth_failed, or not_allowed for an address that is
// not on the list (NUXT_ALLOWED_EMAILS).
export default defineEventHandler(async (event) => {
  const home = appUrl(event)
  const expected = getCookie(event, STATE_COOKIE) ?? ''
  deleteCookie(event, STATE_COOKIE, { path: '/' })
  const failed = (error = 'auth_failed') => sendRedirect(event, `${home}login?error=${error}`)

  const { code, state } = getQuery(event)
  if (typeof code !== 'string' || typeof state !== 'string' || !expected) return failed()
  const a = Buffer.from(state)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return failed()

  const profile = await googleExchange(code, `${home}api/auth/google/callback`)
  const email = profile && profile.emailVerified ? normalizeEmail(profile.email) : null
  if (!profile?.sub || !email) return failed()
  if (!isAllowed(email, useRuntimeConfig().allowedEmails as string)) return failed('not_allowed')

  const account = await accountForGoogle(profile, email)
  await startSession(event, account)
  return sendRedirect(event, home)
})
