import type { H3Event } from 'h3'
import { getRequestURL } from 'h3'

/** The app's address with its base path, ending in "/": NUXT_PUBLIC_URL, else the request's own (development). Google's redirect is built on it. */
export function appUrl(event: H3Event): string {
  const config = useRuntimeConfig()
  const base = config.app.baseURL || '/'
  const origin = (config.publicUrl as string || getRequestURL(event).origin).replace(/\/+$/, '')
  return `${origin}${base.startsWith('/') ? base : `/${base}`}`.replace(/\/?$/, '/')
}
