import axios from 'axios'
import { API_BASE_URL } from '@/constants/config'
import { useAuthStore } from '@/stores/authStore'
import { toApiError } from './errors'

export const api = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  timeout: 30_000,
  // Spring expects repeated keys: status=READY&status=PLACED
  paramsSerializer: { indexes: null },
})

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().session?.token
  if (token && !config.headers.has('Authorization')) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

api.interceptors.response.use(undefined, (e: unknown) => {
  const error = toApiError(e)
  const sent = axios.isAxiosError(e) ? e.config?.headers.get('Authorization') : undefined
  const { session, expire } = useAuthStore.getState()
  // Only when the rejected token is the current one: a late answer must not end a newer session.
  if (error.status === 401 && session && sent === `Bearer ${session.token}`) expire()
  return Promise.reject(error)
})

/** Pass TanStack Query's signal, so that leaving a page or typing on cancels a request nobody needs any more. */
export const get = async <T>(url: string, params?: object, signal?: AbortSignal) => (await api.get<T>(url, { params, signal })).data
export const post = async <T>(url: string, body?: unknown, headers?: Record<string, string>) =>
  (await api.post<T>(url, body, { headers })).data
export const put = async <T>(url: string, body: unknown) => (await api.put<T>(url, body)).data
export const del = async (url: string) => { await api.delete(url) }
