import { deleteCookie, getCookie, getHeader, setCookie } from 'h3'
import type { H3Event } from 'h3'
import { Unauthorized } from './errors'
import { issueSession, readSession, SESSION_COOKIE } from './session'
import { isAllowed } from './sign-in'

export type AuthUser = { id: string }

// The app signs people in itself, with Google (server/api/auth/google/),
// and a session is one HttpOnly cookie on this host
// (session.ts). A Bearer header with the same token is taken too, for
// clients that are not a browser; personal access tokens (mm_pat_…) are
// principal.ts's.

// Secure cookies everywhere except the dev server (http localhost).
// import.meta.dev is the Nuxt-native signal.
export const isSecure = () => !import.meta.dev

function config() {
  const c = useRuntimeConfig()
  return { secret: c.authSecret as string, days: Number(c.sessionDays) || 30, allowed: c.allowedEmails as string }
}

function readToken(event: H3Event): string {
  const header = getHeader(event, 'authorization')
  if (header?.toLowerCase().startsWith('bearer ')) return header.slice(7).trim()
  return getCookie(event, SESSION_COOKIE) ?? ''
}

/**
 * Attempt to authenticate the current request. Sets event.context.user on
 * success and returns the user, or null when there is no valid session —
 * or its address is no longer on the allowed list. Idempotent.
 */
export async function authenticate(event: H3Event): Promise<AuthUser | null> {
  if (event.context.user) return event.context.user
  const { secret, allowed } = config()
  const session = await readSession(readToken(event), secret)
  if (!session || !isAllowed(session.email, allowed)) return null
  const user = { id: session.id }
  event.context.user = user
  return user
}

/** Same shape, but throws Unauthorized when there is no valid session. */
export async function requireAuthUser(event: H3Event): Promise<AuthUser> {
  const user = await authenticate(event)
  if (!user) throw new Unauthorized()
  return user
}

/**
 * The viewer's user id for scoping, or null for anonymous. Bridges the
 * HTTP transport (event.context.user) to the viewer-id the resource
 * data-access functions expect.
 */
export function viewerId(event: H3Event): string | null {
  return event.context.user?.id ?? null
}

/** Synchronous read; null when the middleware hasn't authenticated yet. */
export function getAuthUser(event: H3Event): AuthUser | null {
  return event.context.user ?? null
}

/** Signs this browser in: the session cookie, for as long as the session lasts. */
export async function startSession(event: H3Event, user: { id: string, email: string }) {
  const { secret, days } = config()
  setCookie(event, SESSION_COOKIE, await issueSession(user, secret, days), {
    httpOnly: true, sameSite: 'lax', secure: isSecure(), path: '/', maxAge: days * 86400
  })
}

export function endSession(event: H3Event) {
  deleteCookie(event, SESSION_COOKIE, { path: '/' })
}
