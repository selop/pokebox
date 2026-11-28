import { test, expect } from '@playwright/test'

const cardParam = (url: URL) => url.searchParams.get('card')

for (const [name, viewport] of [
  ['phone-sized', { width: 375, height: 812 }],
  ['desktop', { width: 1280, height: 800 }],
] as const) {
  test.describe(`Dock card navigation (${name})`, () => {
    test.use({ viewport })

    test.beforeEach(async ({ page }) => {
      await page.goto('/?set=sv3-5_en&card=001')
      await expect(page.locator('#canvas-container')).toBeVisible()
      await page.locator('.instructions .dismiss-btn').click()
      await page.locator('.view-btn:has-text("Single")').click()
    })

    test('previous and next are always there', async ({ page }) => {
      await expect(page.locator('button[aria-label="Previous card"]')).toBeVisible()
      await expect(page.locator('button[aria-label="Next card"]')).toBeVisible()
    })

    test('next advances and previous comes back', async ({ page }) => {
      await page.locator('button[aria-label="Next card"]').click()
      await expect.poll(() => cardParam(new URL(page.url()))).not.toBe('001')

      await page.locator('button[aria-label="Previous card"]').click()
      await expect.poll(() => cardParam(new URL(page.url()))).toBe('001')
    })

    test('previous from the first card wraps to the last', async ({ page }) => {
      await page.locator('button[aria-label="Previous card"]').click()
      await expect.poll(() => cardParam(new URL(page.url()))).not.toBe('001')

      await page.locator('button[aria-label="Next card"]').click()
      await expect.poll(() => cardParam(new URL(page.url()))).toBe('001')
    })
  })
}
