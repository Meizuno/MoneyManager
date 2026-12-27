import { describe, it, expect } from 'vitest'
import { issueSession, readSession } from '../../../server/utils/session'

const secret = 'x'.repeat(32)
const ana = { id: 'f3b1c2d4-0000-4000-8000-000000000001', email: 'ana@example.com' }

describe('the session token', () => {
  it('reads back whose it is', async () => {
    expect(await readSession(await issueSession(ana, secret, 30), secret)).toEqual(ana)
  })
  it('is refused under another secret', async () => {
    expect(await readSession(await issueSession(ana, secret, 30), 'y'.repeat(32))).toBeNull()
  })
  it('runs out', async () => {
    const old = await issueSession(ana, secret, 30, new Date(Date.now() - 31 * 86400 * 1000))
    expect(await readSession(old, secret)).toBeNull()
  })
  it('refuses nothing, garbage and a missing secret', async () => {
    expect(await readSession('', secret)).toBeNull()
    expect(await readSession('not.a.token', secret)).toBeNull()
    expect(await readSession(await issueSession(ana, secret, 30), '')).toBeNull()
  })
})
