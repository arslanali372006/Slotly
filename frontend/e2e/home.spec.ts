import { expect, test } from '@playwright/test'

for (const width of [320, 390, 1280]) {
  test(`homepage fits a ${width}px viewport in both languages`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/')
    for (const language of ['en', 'ur']) {
      await page.getByRole('combobox').selectOption(language)
      await expect(page.locator('html')).toHaveAttribute('dir', language === 'ur' ? 'rtl' : 'ltr')
      await expect(page.locator('figure li')).toHaveCount(3)
      await expect(page.locator('main a[href="/signup"]')).toBeVisible()
      await expect(page.locator('main a[href="/login"]')).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => true))
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  })
}
