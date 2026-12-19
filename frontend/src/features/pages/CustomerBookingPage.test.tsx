import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { ToastProvider } from '../../components/ui/Toast'
import { useSessionStore } from '../auth/session'
import { server } from '../../test/server'
import BookingPage from './BookingPage'

const serviceId = '00000000-0000-4000-8000-000000000003'
const staffId = '00000000-0000-4000-8000-000000000004'
const otherStaffId = '00000000-0000-4000-8000-000000000006'
const appointmentDate = '2030-03-10'
const firstSlot = `${appointmentDate}T11:00:00+05:00`
const secondSlot = `${appointmentDate}T12:00:00+05:00`

function setCustomerSession() {
  useSessionStore.setState({
    token: 'test-customer-token',
    user: {
      user_id: '00000000-0000-4000-8000-000000000001',
      tenant_id: '00000000-0000-4000-8000-000000000002',
      role: 'customer',
      name: 'Test customer',
      email: 'customer@example.test',
    },
    tenant: {
      id: '00000000-0000-4000-8000-000000000002',
      slug: 'test-salon',
      name: 'Test salon',
      plan: 'basic',
      status: 'active',
      trial_until: null,
      created_at: '2030-03-01T10:00:00+05:00',
    },
    ready: true,
    error: null,
  })
}

function CurrentLocation() {
  const location = useLocation()
  return <p>{`${location.pathname}${location.search}`}</p>
}

function renderBooking(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/s/:slug/book" element={<BookingPage />} />
            <Route path="/s/:slug/login" element={<CurrentLocation />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function registerAvailabilityHandler() {
  server.use(
    http.get('*/v1/availability', () =>
      HttpResponse.json([
        { staff_id: staffId, staff_name: 'Test staff', slots: [firstSlot, secondSlot] },
        { staff_id: otherStaffId, staff_name: 'Another stylist', slots: [firstSlot] },
      ]),
    ),
  )
}

function registerBookingHandler(onRequest: (body: unknown) => Response) {
  server.use(
    http.post('*/v1/bookings', async ({ request }) => onRequest(await request.json())),
  )
}

function bookingResponse(startAt: string) {
  return {
    id: '00000000-0000-4000-8000-000000000005',
    service_id: serviceId,
    staff_id: staffId,
    start_at: startAt,
    end_at: startAt.includes('11:00:00')
      ? `${appointmentDate}T11:30:00+05:00`
      : `${appointmentDate}T12:30:00+05:00`,
    status: 'confirmed',
    price_pkr: 2500,
    customer_name: 'Test customer',
    customer_phone: '03000000000',
  }
}

beforeEach(() => {
  useSessionStore.setState({ token: null, user: null, tenant: null, ready: true, error: null })
})

describe('customer booking page', () => {
  it('books an appointment with the exact availability timestamp and chosen stylist', async () => {
    setCustomerSession()
    registerAvailabilityHandler()
    let submittedBody: unknown
    registerBookingHandler((body) => {
      submittedBody = body
      return HttpResponse.json(bookingResponse(firstSlot), { status: 201 })
    })

    renderBooking(`/s/test-salon/book?step=3&service=${serviceId}&date=${appointmentDate}`)

    fireEvent.click((await screen.findAllByRole('button', { name: /Appointment at/ }))[0]!)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm appointment' }))

    expect(await screen.findByText('We look forward to seeing you.')).toBeInTheDocument()
    expect(submittedBody).toEqual({
      service_id: serviceId,
      staff_id: staffId,
      start_at: firstSlot,
    })
  })

  it('keeps the booking choices after a 409 and allows choosing another time', async () => {
    setCustomerSession()
    registerAvailabilityHandler()
    let attempts = 0
    registerBookingHandler(() => {
      attempts += 1
      return attempts === 1
        ? HttpResponse.json({ detail: 'That time was just taken' }, { status: 409 })
        : HttpResponse.json(bookingResponse(secondSlot), { status: 201 })
    })

    renderBooking(`/s/test-salon/book?step=3&service=${serviceId}&date=${appointmentDate}`)

    fireEvent.click((await screen.findAllByRole('button', { name: /Appointment at/ }))[0]!)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm appointment' }))

    expect(await screen.findByText('That time was just taken. Please choose another time.')).toBeInTheDocument()
    expect(await screen.findAllByRole('button', { name: /Appointment at/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /12:00/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm appointment' }))

    expect(await screen.findByText('We look forward to seeing you.')).toBeInTheDocument()
    expect(attempts).toBe(2)
  })

  it('redirects guests to salon login with the full wizard state in next', async () => {
    const bookingPath = `/s/test-salon/book?step=4&service=${serviceId}&date=${appointmentDate}&slot=${encodeURIComponent(firstSlot)}`
    renderBooking(bookingPath)

    await waitFor(() => {
      expect(screen.getByText(
        `/s/test-salon/login?next=${encodeURIComponent(bookingPath)}`,
      )).toBeInTheDocument()
    })
  })
})
