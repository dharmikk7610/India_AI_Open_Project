/**
 * The backend address from VITE_API_BASE_URL, ready to put in front of "/api". Empty means same origin.
 * Without https:// a browser would read the address as a path on this website, so that is refused, not guessed.
 */
export function apiOrigin(value: string | undefined): string {
  const address = (value ?? '').trim().replace(/\/+$/, '')
  if (address && !/^https?:\/\/[^\s/?#@]+$/i.test(address)) {
    throw new Error('VITE_API_BASE_URL must be only the backend address, such as https://backend.example.com (with https://, without a path)')
  }
  return address
}
