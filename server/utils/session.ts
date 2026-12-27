import { jwtVerify, SignJWT } from 'jose'

// The session: one HS256 token in an HttpOnly cookie, signed with the app's
// own secret (NUXT_AUTH_SECRET) and holding the user's id and address.
// Nothing is stored for it, so signing out is dropping the cookie; the
// address is there so an account taken off the allowed list is shut out at
// its next request, not when its session runs out. Kept free of Nitro so the
// tests import it directly.

export const SESSION_COOKIE = 'mm_session'

const key = (secret: string) => new TextEncoder().encode(secret)

export type Session = { id: string, email: string }

export async function issueSession(session: Session, secret: string, days: number, now = new Date()): Promise<string> {
  const issued = Math.floor(now.getTime() / 1000)
  return new SignJWT({ email: session.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(session.id)
    .setIssuedAt(issued)
    .setExpirationTime(issued + days * 86400)
    .sign(key(secret))
}

/** Whose a valid, unexpired session token is; null otherwise. */
export async function readSession(token: string, secret: string): Promise<Session | null> {
  if (!token || !secret) return null
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'], requiredClaims: ['exp', 'sub'] })
    const { sub, email } = payload
    return typeof sub === 'string' && sub && typeof email === 'string' && email ? { id: sub, email } : null
  }
  catch {
    return null
  }
}
