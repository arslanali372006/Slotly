import { create } from 'zustand'
import { ApiError, authClient, configureApiClient } from '../../api/client'
import type { components } from '../../api/schema/auth'
import { queryClient } from '../../api/queryClient'
import i18n from '../../i18n'

export type UserRole = 'owner' | 'staff' | 'customer' | 'admin'
export type SessionUser = Omit<components['schemas']['MeOut'], 'role'> & { role: UserRole }

export interface Tenant {
  id: string
  slug: string
  name: string
  plan: 'basic' | 'standard' | 'premium'
  status: 'active' | 'suspended'
  trial_until: string | null
  created_at: string
}

interface SessionState {
  token: string | null
  user: SessionUser | null
  tenant: Tenant | null
  ready: boolean
  error: string | null
  acceptToken: (token: string) => Promise<void>
  restore: () => Promise<void>
  logout: () => void
  clearError: () => void
}

const SESSION_TOKEN_KEY = 'salon_access_token'

function isUserRole(role: string): role is UserRole {
  return role === 'owner' || role === 'staff' || role === 'customer' || role === 'admin'
}

function getStoredToken(): string | null {
  return typeof window === 'undefined' ? null : window.sessionStorage.getItem(SESSION_TOKEN_KEY)
}

async function loadSession(): Promise<void> {
  const userResponse = await authClient.request<components['schemas']['MeOut']>('/v1/auth/me')
  if (!isUserRole(userResponse.role)) {
    throw new Error(i18n.t('auth.unsupportedRole'))
  }

  const user: SessionUser = { ...userResponse, role: userResponse.role }
  const tenant =
    user.role === 'admin'
      ? null
      : await authClient.request<Tenant>('/v1/tenant')

  useSessionStore.setState({ user, tenant, error: null })
}

export function getLoginDestination(pathname: string, search = ''): string {
  const next = encodeURIComponent(`${pathname}${search}`)
  const customerMatch = pathname.match(/^\/s\/([^/]+)/)
  const loginPath = pathname.startsWith('/admin')
    ? '/admin/login'
    : customerMatch
      ? `/s/${customerMatch[1]}/login`
      : '/login'
  return `${loginPath}?next=${next}`
}

function handleUnauthorized(): void {
  const path = `${window.location.pathname}${window.location.search}`
  useSessionStore.getState().logout()
  window.sessionStorage.setItem('session_expired', 'true')
  window.location.assign(getLoginDestination(window.location.pathname, path.slice(window.location.pathname.length)))
}

export const useSessionStore = create<SessionState>((set) => ({
  token: null,
  user: null,
  tenant: null,
  ready: false,
  error: null,
  acceptToken: async (token) => {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, token)
    set({ token, ready: false, error: null })
    try {
      await loadSession()
    } catch (error) {
      const message = error instanceof Error ? error.message : i18n.t('auth.loadAccountError')
      set({ error: message, ready: true })
      throw new Error(message, { cause: error })
    }
    set({ ready: true })
  },
  restore: async () => {
    const token = getStoredToken()
    if (!token) {
      set({ token: null, user: null, tenant: null, ready: true, error: null })
      return
    }

    set({ token, ready: false, error: null })
    try {
      await loadSession()
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        set({ error: error instanceof Error ? error.message : i18n.t('auth.restoreAccountError') })
      }
      throw error
    } finally {
      set({ ready: true })
    }
  },
  logout: () => {
    queryClient.clear()
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY)
    window.sessionStorage.removeItem('session_expired')
    set({ token: null, user: null, tenant: null, ready: true, error: null })
  },
  clearError: () => set({ error: null }),
}))

configureApiClient({
  getToken: () => useSessionStore.getState().token,
  onUnauthorized: handleUnauthorized,
})
