// Sign-in by Google: the Authorization Code flow for a confidential client
// (the secret stays here). CSRF protection is the `state` value, echoed back
// through a short-lived cookie (server/api/auth/google/).

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo'

export type GoogleProfile = { sub: string, email: string, emailVerified: boolean, name: string, picture: string }

export function googleEnabled(): boolean {
  const config = useRuntimeConfig()
  return Boolean(config.googleClientId && config.googleClientSecret)
}

export function googleAuthorizationUrl(state: string, redirectUri: string): string {
  const query = new URLSearchParams({
    client_id: useRuntimeConfig().googleClientId as string,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account'
  })
  return `${AUTH_ENDPOINT}?${query}`
}

/** The profile behind an authorization code; null when Google refuses it. */
export async function googleExchange(code: string, redirectUri: string): Promise<GoogleProfile | null> {
  const config = useRuntimeConfig()
  const token = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId as string,
      client_secret: config.googleClientSecret as string,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    })
  }).catch(() => null)
  const accessToken = token?.ok ? ((await token.json()) as { access_token?: unknown }).access_token : null
  if (typeof accessToken !== 'string' || !accessToken) return null
  // Straight from Google over TLS, so no id_token signature check is needed.
  const info = await fetch(USERINFO_ENDPOINT, { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => null)
  if (!info?.ok) return null
  const data = (await info.json()) as Record<string, unknown>
  return {
    sub: String(data.sub ?? ''),
    email: String(data.email ?? ''),
    emailVerified: data.email_verified === true,
    name: String(data.name ?? ''),
    picture: String(data.picture ?? '')
  }
}
