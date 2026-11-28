import { test, expect } from '@playwright/test'

test('visits the app root url', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.instructions h2')).toHaveText('See the box in real 3D')
  await expect(page.locator('.start-btn')).toBeVisible()
  await expect(page.locator('#canvas-container')).toBeVisible()
})
