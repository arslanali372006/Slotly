import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { ToastProvider } from '../../components/ui/Toast'
import { useSessionStore } from '../auth/session'
import { server } from '../../test/server'
import { CustomerAuthForm } from './CustomerAuthForm'

function CurrentLocation() {
  const location = useLocation()
  return <p>{`${location.pathname}${location.search}`}</p>
}

function renderLogin(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/s/:slug/login" element={<CustomerAuthForm mode="login" />} />
            <Route path="/s/:slug/book" element={<CurrentLocation />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  useSessionStore.setState({ token: null, user: null, tenant: null, ready: true, error: null })
})

describe('customer authentication', () => {
  it('sends the salon slug and resumes the wizard after a successful login', async () => {
    let submittedBody: unknown
    server.use(
      http.post('*/v1/auth/login', async ({ request }) => {
        submittedBody = await request.json()
        return HttpResponse.json({
          access_token: 'test-customer-token',
          token_type: 'bearer',
          role: 'customer',
          tenant_id: '00000000-0000-4000-8000-000000000002',
        })
      }),
      http.get('*/v1/auth/me', () =>
        HttpResponse.json({
          user_id: '00000000-0000-4000-8000-000000000001',
          tenant_id: '00000000-0000-4000-8000-000000000002',
          role: 'customer',
          name: 'Test customer',
          email: 'customer@example.test',
        }),
      ),
    )

    const user = userEvent.setup()
    renderLogin(
      '/s/test-salon/login?next=%2Fs%2Ftest-salon%2Fbook%3Fservice%3D00000000-0000-4000-8000-000000000003%26step%3D3',
    )

    await user.type(await screen.findByLabelText('Email address'), 'customer@example.test')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText(
      '/s/test-salon/book?service=00000000-0000-4000-8000-000000000003&step=3',
    )).toBeInTheDocument()
    expect(submittedBody).toEqual({
      email: 'customer@example.test',
      password: 'password123',
      tenant_slug: 'test-salon',
    })
  })
})
