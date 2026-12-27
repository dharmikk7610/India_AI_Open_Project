import { get, post, put } from '@/services/api/client'
import type { Notification, Profile, RegisterRequest, TokenResponse } from '@/types/api'

export const authApi = {
  login: (email: string, password: string) => post<TokenResponse>('/auth/login', { email, password }),
  register: (body: RegisterRequest) => post<TokenResponse>('/auth/register', body),
  me: () => get<Profile>('/auth/me'),
  rename: (name: string) => put<Profile>('/auth/me', { name }),
  notifications: () => get<Notification[]>('/notifications'),
}
