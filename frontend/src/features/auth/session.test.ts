import { beforeEach, describe, expect, it } from 'vitest'
import { configureApiClient } from '../../api/client'
import { getLoginDestination, useSessionStore } from './session'

describe('session store', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    useSessionStore.setState({ token: null, user: null, tenant: null, ready: false, error: null })
    configureApiClient({
      getToken: () => useSessionStore.getState().token,
      onUnauthorized: () => undefined,
    })
  })

  it('stores the token in sessionStorage and loads the verified user and tenant', async () => {
    await useSessionStore.getState().acceptToken('access-token')

    expect(window.sessionStorage.getItem('salon_access_token')).toBe('access-token')
    expect(useSessionStore.getState().user).toMatchObject({ role: 'owner', email: 'user@example.test' })
    expect(useSessionStore.getState().tenant).toMatchObject({ slug: 'test-salon', status: 'active' })
    expect(useSessionStore.getState().ready).toBe(true)
  })

  it('restores a stored token by verifying the current user', async () => {
    window.sessionStorage.setItem('salon_access_token', 'stored-token')

    await useSessionStore.getState().restore()

    expect(useSessionStore.getState().user?.role).toBe('owner')
    expect(useSessionStore.getState().token).toBe('stored-token')
  })

  it('clears session data when logging out', async () => {
    await useSessionStore.getState().acceptToken('access-token')
    useSessionStore.getState().logout()

    expect(window.sessionStorage.getItem('salon_access_token')).toBeNull()
    expect(useSessionStore.getState()).toMatchObject({ token: null, user: null, tenant: null, ready: true })
  })

  it('preserves the current location and chooses the matching login route', () => {
    expect(getLoginDestination('/app/calendar', '?date=2026-03-10')).toBe(
      '/login?next=%2Fapp%2Fcalendar%3Fdate%3D2026-03-10',
    )
    expect(getLoginDestination('/s/example/book', '?step=time')).toBe(
      '/s/example/login?next=%2Fs%2Fexample%2Fbook%3Fstep%3Dtime',
    )
    expect(
      getLoginDestination(
        '/s/example/book',
        '?service=service-id&stylist=any&date=2030-03-10&slot=2030-03-10T11%3A00%3A00%2B05%3A00&step=4',
      ),
    ).toBe(
      '/s/example/login?next=%2Fs%2Fexample%2Fbook%3Fservice%3Dservice-id%26stylist%3Dany%26date%3D2030-03-10%26slot%3D2030-03-10T11%253A00%253A00%252B05%253A00%26step%3D4',
    )
    expect(getLoginDestination('/admin/reports')).toBe('/admin/login?next=%2Fadmin%2Freports')
  })
})
