import { randomBytes } from 'node:crypto'
import { sendRedirect, setCookie } from 'h3'

// Off to Google. The state cookie only needs to survive the round trip; Lax,
// not Strict, because the callback arrives as a navigation from Google.
const STATE_COOKIE = 'mm_oauth_state'

export default defineEventHandler((event) => {
  const home = appUrl(event)
  if (!googleEnabled()) return sendRedirect(event, `${home}login?error=auth_failed`)
  const state = randomBytes(32).toString('base64url')
  setCookie(event, STATE_COOKIE, state, { httpOnly: true, sameSite: 'lax', secure: isSecure(), path: '/', maxAge: 600 })
  return sendRedirect(event, googleAuthorizationUrl(state, `${home}api/auth/google/callback`))
})
