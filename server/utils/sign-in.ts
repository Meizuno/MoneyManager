// The pure half of signing in: who may. Kept free of Nitro so the tests
// import it directly.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** An address as stored and compared: trimmed and lowercased; null when it isn't one. */
export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && EMAIL.test(email) ? email : null
}

/**
 * The addresses allowed to sign in (NUXT_ALLOWED_EMAILS: comma, space or
 * newline separated). Nobody is allowed when it is empty: an account is
 * only ever opened to a listed address.
 */
export function parseAllowed(list: string): Set<string> {
  return new Set(list.split(/[\s,;]+/).map(normalizeEmail).filter((e): e is string => e !== null))
}

export function isAllowed(email: string, list: string): boolean {
  const normalized = normalizeEmail(email)
  return normalized !== null && parseAllowed(list).has(normalized)
}
