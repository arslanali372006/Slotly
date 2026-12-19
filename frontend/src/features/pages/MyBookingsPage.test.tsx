import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { ToastProvider } from '../../components/ui/Toast'
import { getSalonDateKey } from '../../lib/time'
import { useSessionStore } from '../auth/session'
import { server } from '../../test/server'
import type { Booking } from '../customer/api'
import MyBookingsPage from './MyBookingsPage'

const serviceId = '00000000-0000-4000-8000-000000000003'
const staffId = '00000000-0000-4000-8000-000000000004'
const bookingId = '00000000-0000-4000-8000-000000000005'
const today = getSalonDateKey(new Date())
const firstNewSlot = `${today}T16:00:00+05:00`
const secondNewSlot = `${today}T17:00:00+05:00`

let currentBooking: Booking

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

function renderBookings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/s/test-salon/bookings']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/s/:slug/bookings" element={<MyBookingsPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  currentBooking = {
    id: bookingId,
    service_id: serviceId,
    staff_id: staffId,
    start_at: `${today}T11:00:00+05:00`,
    end_at: `${today}T11:30:00+05:00`,
    status: 'confirmed',
    price_pkr: 2500,
    customer_name: 'Test customer',
    customer_phone: '03000000000',
  }
  setCustomerSession()
  server.use(
    http.get('*/v1/bookings', () => HttpResponse.json([currentBooking])),
    http.post('*/v1/bookings/:bookingId/cancel', () => {
      currentBooking = { ...currentBooking, status: 'cancelled' }
      return HttpResponse.json(currentBooking)
    }),
    http.get('*/v1/availability', () =>
      HttpResponse.json([
        { staff_id: staffId, staff_name: 'Test staff', slots: [firstNewSlot, secondNewSlot] },
      ]),
    ),
  )
})

describe('customer bookings', () => {
  it('confirms cancellation and updates the booking status', async () => {
    renderBookings()

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel appointment' }))
    expect(screen.getByText('This appointment will be cancelled and its time will become available to someone else.'))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel appointment' }))

    expect(await screen.findByText('Cancelled')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel appointment' })).not.toBeInTheDocument()
  })

  it('recovers from a reschedule conflict and submits the exact selected time', async () => {
    let rescheduleAttempts = 0
    let submittedBody: unknown
    server.use(
      http.post('*/v1/bookings/:bookingId/reschedule', async ({ request }) => {
        rescheduleAttempts += 1
        submittedBody = await request.json()
        if (rescheduleAttempts === 1) {
          return HttpResponse.json({ detail: 'That time was just taken' }, { status: 409 })
        }
        currentBooking = {
          ...currentBooking,
          start_at: secondNewSlot,
          end_at: `${today}T17:30:00+05:00`,
        }
        return HttpResponse.json(currentBooking)
      }),
    )
    renderBookings()

    fireEvent.click(await screen.findByRole('button', { name: 'Reschedule' }))
    fireEvent.click((await screen.findAllByRole('button', { name: /Appointment at/ }))[0]!)
    fireEvent.click(screen.getByRole('button', { name: 'Save new time' }))

    expect(await screen.findByText('That time is no longer available. Choose another time.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /5:00/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save new time' }))

    await waitFor(() => expect(rescheduleAttempts).toBe(2))
    expect(submittedBody).toEqual({ start_at: secondNewSlot, staff_id: staffId })
    expect(await screen.findByText('Your appointment was rescheduled.')).toBeInTheDocument()
  })
})
