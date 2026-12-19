import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SALON_TZ } from '../src/config/app.ts'

const services = [
  { name: 'Precision Cut', duration_min: 45, price_pkr: 2500 },
  { name: 'Blowout', duration_min: 30, price_pkr: 1800 },
  { name: 'Color Consultation', duration_min: 30, price_pkr: 0 },
  { name: 'Color Service', duration_min: 120, price_pkr: 7500 },
  { name: 'Signature Treatment', duration_min: 60, price_pkr: 4200 },
]
const openingTime = '09:00:00'
const closingTime = '20:00:00'
const futureBookingCount = 25
const todayStatuses = [
  { endpoint: 'complete', label: 'completed' },
  { endpoint: 'no-show', label: 'no-show' },
  { endpoint: 'cancel', label: 'cancelled' },
]

function getSalonDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SALON_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getSalonTime(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SALON_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.hour}:${values.minute}`
}

function addDays(date, count) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10)
}

function requireRecord(value, description) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`The API returned an invalid ${description}.`)
  }
  return value
}

function requireString(record, key, description) {
  const value = record[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`The API response is missing ${description}.`)
  }
  return value
}

function describeApiError(body, status) {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const { detail } = body
    if (typeof detail === 'string') {
      return detail
    }
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) =>
          typeof item === 'object' && item !== null && 'msg' in item && typeof item.msg === 'string'
            ? item.msg
            : '',
        )
        .filter(Boolean)
      if (messages.length > 0) {
        return messages.join('. ')
      }
    }
  }
  return `Request failed with status ${status}.`
}

async function request(baseUrl, path, { method = 'GET', token, body, fetchImpl }) {
  const url = new URL(path, `${baseUrl.replace(/\/+$/, '')}/`)
  const headers = new Headers()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  let response
  try {
    response = await fetchImpl(url, {
      method,
      headers,
      credentials: 'omit',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown network error.'
    throw new Error(`Could not reach ${method} ${url.pathname}: ${reason}`)
  }

  const text = await response.text()
  let data
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }
  if (!response.ok) {
    throw new Error(`${method} ${url.pathname}: ${describeApiError(data, response.status)}`)
  }
  return data
}

function getApiUrl(environment, key) {
  const value = environment[key]
  if (!value) {
    throw new Error(`Missing ${key}. Copy .env.example to .env or export the variable before seeding.`)
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${key} must be a valid absolute URL.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${key} must use HTTP or HTTPS.`)
  }
  return url.origin
}

function getAvailabilityRows(data) {
  if (!Array.isArray(data)) {
    throw new Error('The availability endpoint returned an invalid response.')
  }
  return data.map((item) => {
    const row = requireRecord(item, 'availability entry')
    if (!Array.isArray(row.slots)) {
      throw new Error('The availability endpoint returned an invalid slot list.')
    }
    return {
      staffId: requireString(row, 'staff_id', 'staff ID in availability'),
      slots: row.slots.map((slot) => {
        if (typeof slot !== 'string' || slot.length === 0) {
          throw new Error('The availability endpoint returned an invalid time slot.')
        }
        return slot
      }),
    }
  })
}

function chooseSlot(rows, offset, usedSlots, description) {
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[(index + offset) % rows.length]
    const startAt = row.slots.find((slot) => !usedSlots.has(`${row.staffId}:${slot}`))
    if (startAt) {
      return { staffId: row.staffId, startAt }
    }
  }
  throw new Error(`No unused availability was returned for ${description}.`)
}

function createCredentials(suffix, kind) {
  return {
    email: `${kind}-${suffix}@example.com`,
    password: randomBytes(18).toString('base64url'),
  }
}

function printCredentials(output, label, credentials) {
  output(`${label} login created`)
  output(`  Email: ${credentials.email}`)
  output(`  Password: ${credentials.password}`)
}

export async function seedDemo({
  environment = process.env,
  fetchImpl = fetch,
  now = new Date(),
  output = console.log,
  randomSuffix = randomBytes(3).toString('hex'),
} = {}) {
  const authUrl = getApiUrl(environment, 'VITE_AUTH_URL')
  const bookingUrl = getApiUrl(environment, 'VITE_BOOKING_URL')
  const salonDate = getSalonDate(now)
  if (getSalonTime(now) >= '19:30') {
    throw new Error(
      `Run the seed before 19:30 in ${SALON_TZ}; the API excludes past slots, which are required for today's status examples.`,
    )
  }

  const slug = `demo-${randomSuffix}`
  const ownerCredentials = createCredentials(randomSuffix, 'owner')
  const registration = requireRecord(
    await request(
      authUrl,
      '/v1/auth/register-tenant',
      {
        method: 'POST',
        body: {
          salon_name: `Studio ${randomSuffix}`,
          slug,
          owner_name: 'Demo Owner',
          ...ownerCredentials,
        },
        fetchImpl,
      },
    ),
    'tenant registration',
  )
  const ownerToken = requireString(registration, 'access_token', 'owner access token')
  printCredentials(output, 'Owner', ownerCredentials)

  const tenant = requireRecord(
    await request(authUrl, '/v1/tenant', { token: ownerToken, fetchImpl }),
    'tenant',
  )
  const tenantSlug = requireString(tenant, 'slug', 'salon slug')

  const serviceRows = []
  for (const service of services) {
    const response = requireRecord(
      await request(bookingUrl, '/v1/services', {
        method: 'POST',
        token: ownerToken,
        body: service,
        fetchImpl,
      }),
      'service',
    )
    serviceRows.push({
      ...service,
      id: requireString(response, 'id', 'service ID'),
    })
  }

  const hours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    start_time: openingTime,
    end_time: closingTime,
  }))
  const staffRows = []
  for (let index = 1; index <= 3; index += 1) {
    const response = requireRecord(
      await request(bookingUrl, '/v1/staff', {
        method: 'POST',
        token: ownerToken,
        body: { name: `Stylist ${index}` },
        fetchImpl,
      }),
      'staff member',
    )
    const staffId = requireString(response, 'id', 'staff ID')
    await request(bookingUrl, `/v1/staff/${encodeURIComponent(staffId)}/hours`, {
      method: 'PUT',
      token: ownerToken,
      body: hours,
      fetchImpl,
    })
    staffRows.push({ id: staffId })
  }

  const customerCredentials = createCredentials(randomSuffix, 'customer')
  const customerRegistration = requireRecord(
    await request(authUrl, '/v1/auth/register-customer', {
      method: 'POST',
      body: {
        tenant_slug: tenantSlug,
        name: 'Demo Customer',
        phone: '0000000',
        ...customerCredentials,
      },
      fetchImpl,
    }),
    'customer registration',
  )
  const customerToken = requireString(customerRegistration, 'access_token', 'customer access token')
  printCredentials(output, 'Customer', customerCredentials)

  const usedSlots = new Set()
  const createBooking = async (service, date, preferredStaff) => {
    const query = new URLSearchParams({ service_id: service.id, date })
    const rows = getAvailabilityRows(
      await request(bookingUrl, `/v1/availability?${query}`, {
        token: customerToken,
        fetchImpl,
      }),
    )
    const selected = chooseSlot(rows, preferredStaff, usedSlots, `${service.name} on ${date}`)
    const booking = requireRecord(
      await request(bookingUrl, '/v1/bookings', {
        method: 'POST',
        token: customerToken,
        body: {
          service_id: service.id,
          staff_id: selected.staffId,
          start_at: selected.startAt,
        },
        fetchImpl,
      }),
      'booking',
    )
    usedSlots.add(`${selected.staffId}:${selected.startAt}`)
    return requireString(booking, 'id', 'booking ID')
  }

  for (const [index, status] of todayStatuses.entries()) {
    const bookingId = await createBooking(serviceRows[1], salonDate, index)
    await request(bookingUrl, `/v1/bookings/${encodeURIComponent(bookingId)}/${status.endpoint}`, {
      method: 'POST',
      token: ownerToken,
      fetchImpl,
    })
  }

  for (let index = 0; index < futureBookingCount; index += 1) {
    const service = serviceRows[index % serviceRows.length]
    const date = addDays(salonDate, (index % 7) + 1)
    await createBooking(service, date, index % staffRows.length)
  }

  output('')
  output(`Seed complete: ${futureBookingCount} upcoming bookings and ${todayStatuses.length} bookings today.`)
  output(`Today's status examples: ${todayStatuses.map(({ label }) => label).join(', ')}.`)
  output(`Booking link: /s/${encodeURIComponent(tenantSlug)}`)
  return {
    customerEmail: customerCredentials.email,
    ownerEmail: ownerCredentials.email,
    slug: tenantSlug,
  }
}

function loadLocalEnvironment() {
  const envFile = fileURLToPath(new URL('../.env', import.meta.url))
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile)
  }
}

async function main() {
  try {
    loadLocalEnvironment()
    await seedDemo()
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error.'
    console.error(`Seed failed: ${message}`)
    process.exitCode = 1
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
