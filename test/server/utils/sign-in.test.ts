import { describe, it, expect } from 'vitest'
import { isAllowed, normalizeEmail, parseAllowed } from '../../../server/utils/sign-in'

describe('normalizeEmail', () => {
  it('trims and lowercases an address', () => {
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com')
  })
  it('refuses what is not one', () => {
    expect(normalizeEmail('ana')).toBeNull()
    expect(normalizeEmail('ana@example')).toBeNull()
    expect(normalizeEmail('a b@example.com')).toBeNull()
  })
})

describe('the allowed list', () => {
  it('takes commas, spaces and newlines, in any case', () => {
    expect([...parseAllowed('Ana@example.com, bo@example.com\ncy@example.com ;x')]).toEqual(['ana@example.com', 'bo@example.com', 'cy@example.com'])
  })
  it('lets in only a listed address', () => {
    expect(isAllowed('ANA@example.com', 'ana@example.com')).toBe(true)
    expect(isAllowed('eve@example.com', 'ana@example.com')).toBe(false)
  })
  it('lets nobody in when empty', () => {
    expect(isAllowed('ana@example.com', '')).toBe(false)
  })
})
