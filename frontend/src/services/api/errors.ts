import axios from 'axios'
import type { ApiErrorBody } from '@/types/api'

/** Every failed call becomes one of these. status 0 means the server could not be reached. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: string[]

  constructor(status: number, code: string, message: string, details: string[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const FALLBACK: Record<number, string> = {
  400: 'Some of the information is not valid.',
  401: 'Please log in again.',
  403: 'You do not have access to this.',
  404: 'This could not be found.',
  409: 'This changed in the meantime. Refresh and try again.',
  429: 'Too many requests. Wait a moment and try again.',
}

export function errorFromBody(status: number, body: unknown): ApiError {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Partial<ApiErrorBody>
  const fallback = FALLBACK[status] ?? 'The server had a problem. Try again shortly.'
  // Server messages for 5xx are generic by design, so the friendlier text wins there.
  const message = status >= 500 ? fallback : b.message || fallback
  return new ApiError(status, b.error ?? 'UNKNOWN', message, Array.isArray(b.details) ? b.details : [])
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  if (axios.isAxiosError(e) && e.response) return errorFromBody(e.response.status, e.response.data)
  if (axios.isAxiosError(e) && e.code === 'ECONNABORTED') return new ApiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.')
  // Browsers hide the reason from the page: offline, server down and blocked by CORS all look the same here.
  return new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection. If it works, the server may be unavailable.')
}

export const errorMessage = (e: unknown) => {
  const error = toApiError(e)
  return error.details.length ? `${error.message}: ${error.details.join(', ')}` : error.message
}
