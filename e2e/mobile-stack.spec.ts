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
    // Open the booster modal
    await page.locator('.set-btn').click()
    await expect(page.locator('.booster-backdrop')).toBeVisible()

    // Click a non-active pack
    await page.locator('.booster-pack:not(.active)').first().click()

    // Modal should close after animation + load
    await expect(page.locator('.booster-backdrop')).toBeHidden({ timeout: 10000 })
  })

  test('the dock stays in stack mode and shows Stack as the view', async ({ page }) => {
    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText('Single')

    // Open pack to enter stack mode
    await page.locator('.set-btn').click()
    await expect(page.locator('.booster-backdrop')).toBeVisible()
    await page.locator('.booster-pack:not(.active)').first().click()
    await expect(page.locator('.booster-backdrop')).toBeHidden({ timeout: 10000 })

    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText('Stack')
    await expect(page.locator('button[aria-label="Previous card"]')).toBeVisible()
    await expect(page.locator('button[aria-label="Next card"]')).toBeVisible()
    await expect(page.locator('.set-btn')).toBeVisible()
    // Slideshow belongs to single view only
    await expect(page.locator('.slideshow-btn')).toBeHidden()
  })

  test('Single in the view switch leaves the stack', async ({ page }) => {
    await page.locator('.set-btn').click()
    await expect(page.locator('.booster-backdrop')).toBeVisible()
    await page.locator('.booster-pack:not(.active)').first().click()
    await expect(page.locator('.booster-backdrop')).toBeHidden({ timeout: 10000 })

    await page.locator('.view-btn:has-text("Single")').click()
    await expect(page.locator('.view-btn[aria-pressed="true"]')).toHaveText('Single')
    await expect(page.locator('.slideshow-btn')).toBeVisible()
  })

  test('calibration and shader panels are hidden on mobile', async ({ page }) => {
    // Settings and Shader toolbar buttons should not exist on mobile
    await expect(page.locator('.toolbar-btn:has-text("Settings")')).toBeHidden()
    await expect(page.locator('.toolbar-btn:has-text("Shader")')).toBeHidden()

    // Panels themselves should not be in the DOM
    await expect(page.locator('.calibration-panel')).toHaveCount(0)
    await expect(page.locator('.shader-panel')).toHaveCount(0)
  })
})
