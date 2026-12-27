import { describe, expect, it } from 'vitest'
import { apiOrigin } from './apiOrigin'

describe('apiOrigin', () => {
  it('uses the same origin when nothing is set', () => {
    expect(apiOrigin(undefined)).toBe('')
    expect(apiOrigin('  ')).toBe('')
  })
  it('cleans up spaces and trailing slashes', () => {
    expect(apiOrigin(' https://api.example.com ')).toBe('https://api.example.com')
    expect(apiOrigin('https://api.example.com//')).toBe('https://api.example.com')
    expect(apiOrigin('http://localhost:8080')).toBe('http://localhost:8080')
  })
  it.each(['api.example.com', '/backend', 'https://api.example.com/api', '"https://api.example.com"', 'https:// api.example.com'])(
    'refuses %s', (value) => expect(() => apiOrigin(value)).toThrow('VITE_API_BASE_URL'))
})
