import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/server'
import { renderAt, Where } from '../../test/render'
import { useSessionStore } from './session'
import { StaffLoginForm } from './StaffLoginForm'

beforeEach(() => {
  useSessionStore.setState({ token: null, user: null, tenant: null, ready: true, error: null })
})

const me = (role: string) =>
  http.get('*/v1/auth/me', () => HttpResponse.json({ user_id: 'u', tenant_id: 't', role, name: 'N', email: 'e@example.com' }))

describe('staff sign-in', () => {
  it('sends the salon address, remembers it and opens the salon workspace', async () => {
    let body: Record<string, unknown> = {}
    server.use(
      http.post('*/v1/auth/login', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ access_token: 'tok', token_type: 'bearer', role: 'owner', tenant_id: 't' })
      }),
    )
    const user = userEvent.setup()
    renderAt('/login', '/login', <StaffLoginForm mode="salon" />, [<Route key="a" path="/app" element={<Where />} />])
    await user.type(screen.getByLabelText('Salon address'), ' Glow-Salon ')
    await user.type(screen.getByLabelText('Email address'), 'sana@example.com')
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app'))
    expect(body).toMatchObject({ tenant_slug: 'glow-salon', email: 'sana@example.com' })
    expect(window.localStorage.getItem('slotly_last_salon')).toBe('glow-salon')
  })

  it('refuses a customer account and does not keep its token', async () => {
    server.use(me('customer'))
    const user = userEvent.setup()
    renderAt('/login', '/login', <StaffLoginForm mode="salon" />)
    await user.type(screen.getByLabelText('Salon address'), 'glow')
    await user.type(screen.getByLabelText('Email address'), 'c@example.com')
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("can't open the salon workspace")
    expect(useSessionStore.getState().token).toBeNull()
    expect(window.sessionStorage.getItem('salon_access_token')).toBeNull()
  })

  it('operator sign-in sends no salon address and only admits admins', async () => {
    let body: Record<string, unknown> = {}
    server.use(
      http.post('*/v1/auth/login', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ access_token: 'tok', token_type: 'bearer', role: 'owner', tenant_id: 't' })
      }),
    )
    const user = userEvent.setup()
    renderAt('/admin/login', '/admin/login', <StaffLoginForm mode="admin" />)
    expect(screen.queryByLabelText('Salon address')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Email address'), 'ops@example.com')
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('not a platform operator')
    expect(body).not.toHaveProperty('tenant_slug')
  })
})
