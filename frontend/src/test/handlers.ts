import { http, HttpResponse } from 'msw'

const userId = '00000000-0000-4000-8000-000000000001'
const tenantId = '00000000-0000-4000-8000-000000000002'
const serviceId = '00000000-0000-4000-8000-000000000003'
const staffId = '00000000-0000-4000-8000-000000000004'
const bookingId = '00000000-0000-4000-8000-000000000005'

const booking = {
  id: bookingId,
  service_id: serviceId,
  staff_id: staffId,
  start_at: '2026-03-10T11:00:00+05:00',
  end_at: '2026-03-10T11:30:00+05:00',
  status: 'confirmed',
  price_pkr: 0,
  customer_name: 'Test customer',
  customer_phone: '03000000000',
}

export const handlers = [
  http.post('*/v1/auth/login', () =>
    HttpResponse.json(
      { access_token: 'test-access-token', token_type: 'bearer', role: 'owner', tenant_id: tenantId },
      { status: 200 },
    ),
  ),
  http.post('*/v1/auth/register-tenant', () =>
    HttpResponse.json(
      { access_token: 'test-access-token', token_type: 'bearer', role: 'owner', tenant_id: tenantId },
      { status: 201 },
    ),
  ),
  http.post('*/v1/auth/register-customer', () =>
    HttpResponse.json(
      { access_token: 'test-customer-token', token_type: 'bearer', role: 'customer', tenant_id: tenantId },
      { status: 201 },
    ),
  ),
  http.get('*/v1/auth/me', () =>
    HttpResponse.json({
      user_id: userId,
      tenant_id: tenantId,
      role: 'owner',
      name: 'Test user',
      email: 'user@example.test',
    }),
  ),
  http.get('*/v1/public/salons/:slug', ({ params }) =>
    HttpResponse.json({
      name: 'Test salon',
      slug: params.slug,
      services: [{ id: serviceId, name: 'Test service', duration_min: 30, price_pkr: 0 }],
      staff: [{ id: staffId, name: 'Test staff' }],
    }),
  ),
  http.get('*/v1/tenant', () =>
    HttpResponse.json({
      id: tenantId,
      slug: 'test-salon',
      name: 'Test salon',
      plan: 'basic',
      status: 'active',
      trial_until: null,
      created_at: '2026-03-01T10:00:00+05:00',
    }),
  ),
  http.delete('*/v1/tenant', () => new HttpResponse(null, { status: 204 })),
  http.get('*/v1/tenant/export/:table.csv', () =>
    new HttpResponse('', { status: 200, headers: { 'Content-Type': 'text/csv' } }),
  ),
  http.post('*/v1/users', () =>
    HttpResponse.json({ id: userId, email: 'staff@example.test', role: 'staff', name: 'Test staff' }, { status: 201 }),
  ),
  http.get('*/v1/services', () =>
    HttpResponse.json([
      { id: serviceId, name: 'Test service', duration_min: 30, price_pkr: 0, active: true },
    ]),
  ),
  http.post('*/v1/services', () =>
    HttpResponse.json(
      { id: serviceId, name: 'Test service', duration_min: 30, price_pkr: 0, active: true },
      { status: 201 },
    ),
  ),
  http.patch('*/v1/services/:serviceId', () =>
    HttpResponse.json({ id: serviceId, name: 'Test service', duration_min: 30, price_pkr: 0, active: true }),
  ),
  http.get('*/v1/staff', () => HttpResponse.json([{ id: staffId, name: 'Test staff', branch_id: null }])),
  http.post('*/v1/staff', () =>
    HttpResponse.json({ id: staffId, name: 'Test staff', branch_id: null, active: true }, { status: 201 }),
  ),
  http.get('*/v1/staff/:staffId/hours', () => HttpResponse.json([])),
  http.put('*/v1/staff/:staffId/hours', () =>
    HttpResponse.json({ staff_id: staffId, blocks: [] }),
  ),
  http.get('*/v1/branches', () => HttpResponse.json([])),
  http.post('*/v1/branches', () =>
    HttpResponse.json({ id: tenantId, name: 'Test branch', address: null }, { status: 201 }),
  ),
  http.get('*/v1/availability', () => HttpResponse.json([])),
  http.get('*/v1/bookings', () => HttpResponse.json([])),
  http.post('*/v1/bookings', () => HttpResponse.json(booking, { status: 201 })),
  http.get('*/v1/bookings/:bookingId', () => HttpResponse.json(booking)),
  http.post('*/v1/bookings/:bookingId/cancel', () => HttpResponse.json({ ...booking, status: 'cancelled' })),
  http.post('*/v1/bookings/:bookingId/reschedule', () => HttpResponse.json(booking)),
  http.post('*/v1/bookings/:bookingId/check-in', () => HttpResponse.json({ ...booking, status: 'checked_in' })),
  http.post('*/v1/bookings/:bookingId/complete', () => HttpResponse.json({ ...booking, status: 'completed' })),
  http.post('*/v1/bookings/:bookingId/no-show', () => HttpResponse.json({ ...booking, status: 'no_show' })),
  http.get('*/v1/dashboard', () =>
    HttpResponse.json({
      from: '2026-03-01',
      to: '2026-03-01',
      bookings: 0,
      cancelled: 0,
      completed: 0,
      no_shows: 0,
      revenue_pkr: 0,
      booked_minutes: 0,
      no_show_rate: 0,
      utilisation: 0,
      per_day: [],
    }),
  ),
  http.get('*/v1/invoices', () => HttpResponse.json([])),
  http.get('*/v1/usage/messages', () =>
    HttpResponse.json({
      month: '2026-03-01',
      plan: 'basic',
      allowance: 300,
      by_channel: {},
      total: 0,
      over_allowance: 0,
      billable_sms: 0,
    }),
  ),
  http.get('*/v1/operator/tenants', () => HttpResponse.json([])),
  http.get('*/v1/operator/summary', () =>
    HttpResponse.json({
      active_tenants: 0,
      monthly_recurring_revenue_pkr: 0,
      queue: { pending: 0, dead: 0, done: 0, oldest_pending_age_s: 0 },
    }),
  ),
  http.get('*/v1/operator/dead-letters', () => HttpResponse.json([])),
  http.post('*/v1/operator/invoices/run', () => HttpResponse.json({ month: '2026-03-01', created: 0 })),
  http.delete('*/v1/operator/tenants/:tenantId', () => new HttpResponse(null, { status: 204 })),
]
