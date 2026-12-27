// Augment H3's request context with the fields our middleware /
// services attach. Keeps `event.context.user` / `requestId` typed everywhere they're read, instead of relying on
// `as AuthUser` casts at the call site.

import type { AuthUser } from '../utils/auth'

declare module 'h3' {
  interface H3EventContext {
    user?: AuthUser
    requestId?: string
  }
}

export {}
