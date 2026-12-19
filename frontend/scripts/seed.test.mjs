import assert from 'node:assert/strict'
import { test } from 'node:test'
import { seedDemo } from './seed.mjs'

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test('seedDemo creates documented demo data and returns usable login details', async () => {
  const calls = []
  const bookings = []
  const serviceDurations = new Map()
  let serviceNumber = 0
  let staffNumber = 0
  let bookingNumber = 0
  const ownerToken = 'owner-test-token'
  const customerToken = 'customer-test-token'
  const now = new Date('2026-03-10T12:00:00.000Z')

  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input)
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ body, method, path: url.pathname, token: new Headers(init.headers).get('Authorization') })

    if (url.pathname === '/v1/auth/register-tenant') {
      return jsonResponse({ access_token: ownerToken }, 201)
    }
    if (url.pathname === '/v1/tenant') {
      return jsonResponse({ slug: body?.slug ?? 'demo-test01' })
    }
    if (url.pathname === '/v1/services' && method === 'POST') {
      serviceNumber += 1
      const id = `service-${serviceNumber}`
      serviceDurations.set(id, body.duration_min)
      return jsonResponse({ id }, 201)
    }
    if (url.pathname === '/v1/staff' && method === 'POST') {
      staffNumber += 1
      return jsonResponse({ id: `staff-${staffNumber}` }, 201)
    }
    if (url.pathname.endsWith('/hours') && method === 'PUT') {
      assert.equal(body.length, 7)
      return jsonResponse({ blocks: body })
    }
    if (url.pathname === '/v1/auth/register-customer') {
      return jsonResponse({ access_token: customerToken }, 201)
    }
    if (url.pathname === '/v1/availability') {
      const serviceId = url.searchParams.get('service_id')
      const duration = serviceDurations.get(serviceId)
      const date = url.searchParams.get('date')
      assert.ok(serviceId)
      assert.ok(date)
      const today = '2026-03-10'
      const candidates = []
      for (let startMinute = 9 * 60; startMinute + duration <= 20 * 60; startMinute += 15) {
        const hour = String(Math.floor(startMinute / 60)).padStart(2, '0')
        const minute = String(startMinute % 60).padStart(2, '0')
        if (date === today && startMinute <= 17 * 60) {
          continue
        }
        const startAt = `${date}T${hour}:${minute}:00+05:00`
        candidates.push({ startAt, startMinute })
      }
      return jsonResponse(
        ['staff-1', 'staff-2', 'staff-3'].map((staffId) => ({
          staff_id: staffId,
          slots: candidates
            .filter(({ startMinute }) => {
              const endMinute = startMinute + duration
              return !bookings.some((booking) => {
                if (booking.staffId !== staffId || booking.date !== date) {
                  return false
                }
                if (booking.status === 'cancelled' || booking.status === 'no_show') {
                  return false
                }
                const bookingStart = booking.startMinute
                const bookingEnd = bookingStart + serviceDurations.get(booking.serviceId)
                return startMinute < bookingEnd && endMinute > bookingStart
              })
            })
            .map(({ startAt }) => startAt),
        })),
      )
    }
    if (url.pathname === '/v1/bookings' && method === 'POST') {
      bookingNumber += 1
      const booking = {
        id: `booking-${bookingNumber}`,
        serviceId: body.service_id,
        staffId: body.staff_id,
        startAt: body.start_at,
        date: body.start_at.slice(0, 10),
        startMinute: Number(body.start_at.slice(11, 13)) * 60 + Number(body.start_at.slice(14, 16)),
        status: 'confirmed',
      }
      bookings.push(booking)
      return jsonResponse({ id: booking.id }, 201)
    }
    const transition = url.pathname.match(/^\/v1\/bookings\/(booking-\d+)\/(complete|no-show|cancel)$/)
    if (transition) {
      const booking = bookings.find(({ id }) => id === transition[1])
      assert.ok(booking)
      booking.status =
        transition[2] === 'complete' ? 'completed' : transition[2] === 'no-show' ? 'no_show' : 'cancelled'
      return jsonResponse({ id: booking.id, status: booking.status })
    }

    assert.fail(`Unexpected API request: ${method} ${url.pathname}`)
  }

  const output = []
  const result = await seedDemo({
    environment: {
      VITE_AUTH_URL: 'http://auth.test',
      VITE_BOOKING_URL: 'http://booking.test',
    },
    fetchImpl,
    now,
    output: (line) => output.push(line),
    randomSuffix: 'test01',
  })

  assert.equal(result.slug, 'demo-test01')
  assert.equal(bookingNumber, 28)
  assert.equal(bookings.filter(({ date }) => date === '2026-03-10').length, 3)
  assert.deepEqual(
    bookings.filter(({ date }) => date === '2026-03-10').map(({ status }) => status),
    ['completed', 'no_show', 'cancelled'],
  )
  assert.equal(calls.filter(({ path, method }) => path === '/v1/services' && method === 'POST').length, 5)
  assert.equal(calls.filter(({ path, method }) => path === '/v1/staff' && method === 'POST').length, 3)
  assert.equal(calls.filter(({ path }) => path.endsWith('/hours')).length, 3)
  assert.ok(
    calls
      .filter(({ path, method }) => path === '/v1/bookings' && method === 'POST')
      .every(({ token }) => token === `Bearer ${customerToken}`),
  )
  assert.ok(calls.filter(({ path }) => /\/(complete|no-show|cancel)$/.test(path)).every(({ token }) => token === `Bearer ${ownerToken}`))
  const printedOutput = output.join('\n')
  assert.match(printedOutput, new RegExp(result.ownerEmail))
  assert.match(printedOutput, new RegExp(result.customerEmail))
  assert.match(printedOutput, /\/s\/demo-test01/)
  assert.match(printedOutput, /completed, no-show, cancelled/)
  assert.ok(!printedOutput.includes(ownerToken))
  assert.ok(!printedOutput.includes(customerToken))
})

test('seedDemo rejects missing API configuration before making requests', async () => {
  let requested = false
  await assert.rejects(
    seedDemo({
      environment: {},
      fetchImpl: async () => {
        requested = true
        return jsonResponse({})
      },
      now: new Date('2026-03-10T12:00:00.000Z'),
    }),
    /Missing VITE_AUTH_URL/,
  )
  assert.equal(requested, false)
})
