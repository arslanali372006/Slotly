import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Full product journey against the real backend: owner sets up a salon, a customer books,
// the owner runs the day, and the numbers show up. Needs the backend stack and (optionally) an operator account:
//   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD  (see docs/FRONTEND_API.md section 7, item 11)
const id = Math.random().toString(36).slice(2, 7)
const slug = `e2e-${id}`
const owner = { email: `owner-${id}@example.com`, password: 'password-123' }

test.describe.configure({ mode: 'serial' })

test('owner sets up the salon', async ({ page }) => {
  await page.goto('/signup')
  await page.getByLabel('Salon name').fill(`E2E ${id}`)
  await page.getByLabel('Booking link').fill(slug)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('radio', { name: /Standard/ }).check({ force: true })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Your name').fill('Sana Owner')
  await page.getByLabel('Email address').fill(owner.email)
  await page.getByLabel('Password').fill(owner.password)
  await page.getByRole('button', { name: 'Create my salon' }).click()
  await expect(page).toHaveURL(/\/app$/)
  await expect(page.getByText(/Free trial/)).toBeVisible()

  await page.goto('/app/services')
  await page.getByRole('button', { name: 'Add service' }).first().click()
  await page.getByLabel('Service name').fill('Haircut')
  await page.getByLabel('Duration (minutes)').fill('45')
  await page.getByLabel('Price (PKR)').fill('2500')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Haircut' })).toBeVisible()

  await page.goto('/app/team')
  await page.getByRole('button', { name: 'Add stylist' }).first().click()
  await page.getByLabel('Stylist name').fill('Ayesha')
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click()
  await expect(page.getByText('Ayesha')).toBeVisible()
  await page.getByRole('tab', { name: 'Working hours' }).click()
  await page.getByRole('button', { name: /Add hours/ }).first().click()
  // Round-the-clock hours so the test never depends on the time of day it runs.
  await page.getByLabel('Opens').first().fill('00:00')
  await page.getByLabel('Closes').first().fill('23:45')
  await page.getByRole('button', { name: 'Copy Monday to all days' }).click()
  await page.getByRole('button', { name: 'Save working hours' }).click()
  await expect(page.getByText('Working hours saved').first()).toBeVisible()
})

test('a customer books and the owner completes it', async ({ browser }) => {
  const customer = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage()
  await customer.goto(`/s/${slug}/register`)
  await customer.getByLabel('Full name').fill('Maria Customer')
  await customer.getByLabel('Email address').fill(`cust-${id}@example.com`)
  await customer.getByLabel('Phone number').fill('03001234567')
  await customer.getByLabel('Password').fill('custpass-123')
  await customer.locator('button[type=submit]').click()
  await expect(customer).toHaveURL(/\/book$/)
  await customer.getByText('Haircut').first().click()
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.locator('button:has-text("PM"), button:has-text("AM")').first().click()
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.getByRole('button', { name: 'Confirm appointment' }).click()
  await expect(customer.getByText('Your appointment is booked').first()).toBeVisible()

  const ownerPage = await (await browser.newContext()).newPage()
  await ownerPage.goto('/login')
  await ownerPage.getByLabel('Salon address').fill(slug)
  await ownerPage.getByLabel('Email address').fill(owner.email)
  await ownerPage.getByLabel('Password').fill(owner.password)
  await ownerPage.locator('button[type=submit]').click()
  await expect(ownerPage).toHaveURL(/\/app$/)
  await ownerPage.goto('/app/calendar')
  await ownerPage.getByText('Maria Customer').click()
  await ownerPage.getByRole('button', { name: 'Mark completed' }).click()
  await expect(ownerPage.getByText('Booking updated').first()).toBeVisible()
  await ownerPage.goto('/app')
  await ownerPage.getByRole('button', { name: 'Today' }).click()
  await expect(ownerPage.getByText('Rs 2,500').first()).toBeVisible({ timeout: 25_000 })
})

for (const path of ['/', '/signup', '/login', `/s/${slug}`, `/s/${slug}/login`]) {
  test(`no serious accessibility violations on ${path.replace(slug, ':slug')}`, async ({ page }) => {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
  })
}

test('operator console lists the salon', async ({ page }) => {
  test.skip(!process.env.E2E_ADMIN_EMAIL, 'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run this')
  await page.goto('/admin/login')
  await page.getByLabel('Email address').fill(process.env.E2E_ADMIN_EMAIL ?? '')
  await page.getByLabel('Password').fill(process.env.E2E_ADMIN_PASSWORD ?? '')
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('cell', { name: new RegExp(`^E2E ${id} /s/`) })).toBeVisible()
})
