// Pre-route auth pass for PAGE (SSR) requests only: the session is read
// once, so the first render knows who is signed in. API auth is decided
// per operation by authorize() in the services, the MCP endpoint and the
// prompt handlers (session cookie, Bearer session token, or PAT).
export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  if (path.startsWith('/api/')) return
  if (path.includes('.')) return // static asset
  await authenticate(event)
})
