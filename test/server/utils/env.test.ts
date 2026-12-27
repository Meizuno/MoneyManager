import { describe, it, expect } from 'vitest'
import { envSchema } from '../../../server/utils/env'

const valid = {
  NUXT_DATABASE_URL: 'postgresql://user:pass@localhost:5432/money',
  NUXT_AUTH_SECRET: 'x'.repeat(32)
}

describe('envSchema', () => {
  it('accepts a valid environment and ignores unrelated keys', () => {
    const result = envSchema.safeParse({ ...valid, PATH: '/usr/bin', HOME: '/root' })
    expect(result.success).toBe(true)
  })

  it('rejects a missing database URL', () => {
    const result = envSchema.safeParse({ NUXT_AUTH_SECRET: valid.NUXT_AUTH_SECRET })
    expect(result.success).toBe(false)
  })

  it('rejects a missing or short session secret', () => {
    expect(envSchema.safeParse({ NUXT_DATABASE_URL: valid.NUXT_DATABASE_URL }).success).toBe(false)
    expect(envSchema.safeParse({ ...valid, NUXT_AUTH_SECRET: 'short' }).success).toBe(false)
  })

  it('takes an empty or a real public address, nothing else', () => {
    expect(envSchema.safeParse({ ...valid, NUXT_PUBLIC_URL: '' }).success).toBe(true)
    expect(envSchema.safeParse({ ...valid, NUXT_PUBLIC_URL: 'https://money.example.com' }).success).toBe(true)
    expect(envSchema.safeParse({ ...valid, NUXT_PUBLIC_URL: 'money' }).success).toBe(false)
  })
})
