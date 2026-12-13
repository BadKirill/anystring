import { expect, test } from '@playwright/test'

import { APP_URL } from './helpers'

test('Settings can turn usage statistics off', async ({ page }) => {
  await page.goto(APP_URL)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  const stats = page.getByRole('switch', {
    name: 'Usage statistics',
    checked: true,
  })
  await expect(stats).toBeVisible()
  await stats.click()
  await expect(
    page.getByRole('switch', {
      name: 'Usage statistics',
      checked: false,
    }),
  ).toBeVisible()
})
