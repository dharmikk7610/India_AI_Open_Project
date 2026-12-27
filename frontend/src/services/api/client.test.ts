import { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/authStore'
import { api, get, post } from './client'

/** Answers like a server would, without a network. */
function answer(status: number, data: unknown, type = 'application/json') {
  const seen: InternalAxiosRequestConfig[] = []
  api.defaults.adapter = async (config) => {
    seen.push(config)
    const response = { status, statusText: '', data, headers: { 'content-type': type }, config }
    if (status >= 400) throw new AxiosError('failed', undefined, config, null, response)
    return response
  }
  return seen
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  useAuthStore.setState({ session: null, expired: false })
})
afterEach(() => vi.unstubAllGlobals())

const session = { id: '1', role: 'CUSTOMER' as const, token: 'abc', expiresAt: Date.now() + 60_000 }

describe('api client', () => {
  it('registers with a JSON POST to /api/auth/register and no token', async () => {
    const seen = answer(200, { ok: true })
    await expect(post('/auth/register', { email: 'a@example.com' })).resolves.toEqual({ ok: true })
    expect(api.getUri(seen[0])).toBe('/api/auth/register')
    expect(seen[0].method).toBe('post')
    expect(seen[0].headers.get('Content-Type')).toBe('application/json')
    expect(seen[0].headers.has('Authorization')).toBe(false)
  })
  it('sends the token of the session', async () => {
    useAuthStore.setState({ session })
    const seen = answer(200, [])
    await get('/notifications')
    expect(seen[0].headers.get('Authorization')).toBe('Bearer abc')
  })
  it('ends the session on 401, but keeps it on 403', async () => {
    useAuthStore.setState({ session })
    answer(403, {})
    await expect(get('/admin/overview')).rejects.toMatchObject({ status: 403 })
    expect(useAuthStore.getState().session).not.toBeNull()
    answer(401, {})
    await expect(get('/orders')).rejects.toMatchObject({ status: 401 })
    expect(useAuthStore.getState()).toMatchObject({ session: null, expired: true })
  })
  it('never treats a web page as data', async () => {
    answer(200, '<!doctype html>', 'text/html; charset=utf-8')
    await expect(get('/orders')).rejects.toMatchObject({ code: 'NOT_THE_API' })
  })
  it('tells a timeout from a blocked or unreachable server', async () => {
    api.defaults.adapter = async (config) => { throw new AxiosError('timeout', AxiosError.ECONNABORTED, config) }
    await expect(get('/orders')).rejects.toMatchObject({ status: 0, code: 'TIMEOUT' })
    api.defaults.adapter = async (config) => { throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config) }
    await expect(get('/orders')).rejects.toMatchObject({ status: 0, code: 'NETWORK' })
  })
})
