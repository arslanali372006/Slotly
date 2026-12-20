import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/server'
import { renderAt, Where } from '../../test/render'
import { useSessionStore } from '../auth/session'
import SignupPage, { slugFromName } from './SignupPage'

beforeEach(() => {
  useSessionStore.setState({ token: null, user: null, tenant: null, ready: true, error: null })
})

describe('slugFromName', () => {
  it('makes a valid address from a salon name', () => {
    expect(slugFromName("Glow & Co. Salon!")).toBe('glow-co-salon')
    expect(slugFromName('  --Ayesha’s Studio--  ')).toBe('ayesha-s-studio')
    expect(slugFromName('x'.repeat(60))).toHaveLength(40)
  })
})

describe('salon sign-up', () => {
  it('suggests an address, then sends the chosen plan and owner details', async () => {
    let body: Record<string, unknown> = {}
    server.use(
      http.post('*/v1/auth/register-tenant', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ access_token: 't', token_type: 'bearer', role: 'owner', tenant_id: 'x' }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/signup', '/signup', <SignupPage />, [<Route key="app" path="/app" element={<Where />} />])

    await user.type(screen.getByLabelText('Salon name'), 'Glow Salon')
    expect(screen.getByLabelText('Booking link')).toHaveValue('glow-salon')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await user.click(screen.getByRole('radio', { name: /Premium/ }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await user.type(screen.getByLabelText('Your name'), 'Sana')
    await user.type(screen.getByLabelText('Email address'), 'sana@example.com')
    await user.type(screen.getByLabelText('Password'), 'long-enough-1')
    await user.click(screen.getByRole('button', { name: 'Create my salon' }))

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app'))
    expect(body).toMatchObject({ salon_name: 'Glow Salon', slug: 'glow-salon', plan: 'premium', owner_name: 'Sana', email: 'sana@example.com' })
    expect(body).not.toHaveProperty('phone')
  })

  it('blocks a bad address and returns to step one when the address is taken', async () => {
    server.use(
      http.post('*/v1/auth/register-tenant', () => HttpResponse.json({ detail: 'Slug already taken' }, { status: 409 })),
    )
    const user = userEvent.setup()
    renderAt('/signup', '/signup', <SignupPage />)

    await user.type(screen.getByLabelText('Salon name'), 'Glow')
    await user.clear(screen.getByLabelText('Booking link'))
    await user.type(screen.getByLabelText('Booking link'), 'ab')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/3 to 40 lowercase letters/, { selector: 'p[role=alert]' })).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Booking link'))
    await user.type(screen.getByLabelText('Booking link'), 'glow-salon')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.type(screen.getByLabelText('Your name'), 'Sana')
    await user.type(screen.getByLabelText('Email address'), 'sana@example.com')
    await user.type(screen.getByLabelText('Password'), 'long-enough-1')
    await user.click(screen.getByRole('button', { name: 'Create my salon' }))

    expect(await screen.findByText('That address is already taken. Try another.')).toBeInTheDocument()
    expect(screen.getByLabelText('Booking link')).toBeVisible()
  })
})
