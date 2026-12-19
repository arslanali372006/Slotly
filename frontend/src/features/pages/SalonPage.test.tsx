import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { ToastProvider } from '../../components/ui/Toast'
import { server } from '../../test/server'
import SalonPage from './SalonPage'

function renderSalonPage(slug = 'test-salon') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[`/s/${slug}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/s/:slug" element={<SalonPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('public salon page', () => {
  it('shows salon services and staff from the public API', async () => {
    renderSalonPage()

    expect(await screen.findByRole('heading', { name: 'Test salon' })).toBeInTheDocument()
    expect(screen.getByText('Test service')).toBeInTheDocument()
    expect(screen.getByText('Test staff')).toBeInTheDocument()
  })

  it('shows a friendly not-found state for an unknown salon', async () => {
    server.use(
      http.get('*/v1/public/salons/missing-salon', () =>
        HttpResponse.json({ detail: 'Not Found' }, { status: 404 }),
      ),
    )
    renderSalonPage('missing-salon')

    expect(await screen.findByRole('heading', { name: 'This salon page is unavailable' })).toBeInTheDocument()
  })

  it('shows a retry-after countdown for a rate-limited public request', async () => {
    server.use(
      http.get('*/v1/public/salons/test-salon', () =>
        HttpResponse.json({ detail: 'Too many requests' }, {
          status: 429,
          headers: { 'Retry-After': '30' },
        }),
      ),
    )
    renderSalonPage()

    expect(await screen.findByText('Too many attempts. Try again in 30 seconds.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled()
  })
})
