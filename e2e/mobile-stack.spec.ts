import { test, expect } from '@playwright/test'

test.use({
  viewport: { width: 375, height: 812 },
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
})

test.describe('Mobile stack cards', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#canvas-container')).toBeVisible()
    // Dismiss the motion prompt
    await page.locator('.instructions .dismiss-btn').click()
  })

  test('pack opening enters stack mode and hides modal', async ({ page }) => {
    // Open the set picker
    await page.locator('.set-btn').click()
    await expect(page.locator('.picker')).toBeVisible()

    // Bring the next pack to the middle and open it
    await page.locator('button[aria-label="Next pack"]').click()
    await page.locator('.pack.pack--focus').click()

    // The picker closes once the pack is open and the set has loaded
    await expect(page.locator('.picker')).toBeHidden({ timeout: 10000 })
  })

  test('the dock stays in stack mode and shows Stack as the view', async ({ page }) => {
    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText('Single')

    // Open pack to enter stack mode
    await page.locator('.set-btn').click()
    await expect(page.locator('.picker')).toBeVisible()
    await page.locator('button[aria-label="Next pack"]').click()
    await page.locator('.pack.pack--focus').click()
    await expect(page.locator('.picker')).toBeHidden({ timeout: 10000 })

    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText('Stack')
    await expect(page.locator('button[aria-label="Previous card"]')).toBeVisible()
    await expect(page.locator('button[aria-label="Next card"]')).toBeVisible()
    await expect(page.locator('.set-btn')).toBeVisible()
    // Slideshow belongs to single view only
    await expect(page.locator('.slideshow-btn')).toBeHidden()
  })

  test('Single in the view switch leaves the stack', async ({ page }) => {
    await page.locator('.set-btn').click()
    await expect(page.locator('.picker')).toBeVisible()
    await page.locator('button[aria-label="Next pack"]').click()
    await page.locator('.pack.pack--focus').click()
    await expect(page.locator('.picker')).toBeHidden({ timeout: 10000 })

    await page.locator('.view-btn:has-text("Single")').click()
    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText('Single')
    await expect(page.locator('.slideshow-btn')).toBeVisible()
  })

  test('Tune on mobile has the basics but not the developer pages', async ({ page }) => {
    await page.locator('#tune-toggle').click()
    const drawer = page.locator('.tune-drawer')
    await expect(drawer.getByText('Holo intensity')).toBeVisible()
    await expect(drawer.getByText('Motion is off')).toBeVisible()
    await expect(drawer.getByText('Advanced')).toHaveCount(0)
    await expect(drawer.getByText('Your screen')).toHaveCount(0)

    await drawer.getByLabel('Close Tune').click()
    await expect(drawer).toBeHidden()
  })
})
