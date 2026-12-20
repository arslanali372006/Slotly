import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/server'
import { renderAt, Where } from '../../test/render'
import { useSessionStore } from '../auth/session'
import SettingsPage from './SettingsPage'

beforeEach(() => {
  useSessionStore.setState({
    token: 'tok',
    ready: true,
    error: null,
    user: { user_id: 'u', tenant_id: 't', role: 'owner', name: 'Sana', email: 's@example.com' },
    tenant: { id: 't', slug: 'glow-salon', name: 'Glow Salon', plan: 'standard', status: 'active', trial_until: null, created_at: '2026-12-01T00:00:00Z' },
  })
})

describe('delete salon', () => {
  it('stays disabled until the salon address is typed, then deletes and signs out', async () => {
    let body: unknown
    server.use(
      http.delete('*/v1/tenant', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/app/settings', '/app/settings', <SettingsPage />, [<Route key="home" path="/" element={<Where />} />])
    await user.click(screen.getByRole('button', { name: 'Delete salon' }))
    const dialog = await screen.findByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'Delete forever' })
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/Type glow-salon/), 'glow-sal')
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/Type glow-salon/), 'on')
    expect(confirm).toBeEnabled()
    await user.click(confirm)
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/'))
    expect(body).toEqual({ confirm_slug: 'glow-salon' })
    expect(useSessionStore.getState().token).toBeNull()
  })
})
