import { expect, test } from '@playwright/test'

test('the booking app loads while the booking API is healthy', async ({ page, request }) => {
  const bookingUrl = process.env.VITE_BOOKING_URL
  if (!bookingUrl) {
    throw new Error('VITE_BOOKING_URL must be set for the backend smoke test.')
  }

  const healthResponse = await request.get(new URL('/health', bookingUrl).toString())
  expect(healthResponse.ok()).toBe(true)

  await page.goto('/')
  await expect(page.getByRole('heading', { name: "Your salon's calendar, always full and never double-booked." })).toBeVisible()
})
