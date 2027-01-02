import { expect, test } from '@playwright/test'

import { APP_URL, stubMicrophoneDenied } from './helpers'

test.describe('live deploy smoke', () => {
  test('app loads with title, tuning picker, and string buttons', async ({ page }) => {
    // WebKit can leave permission pending, which correctly shows Cancel instead.
    await stubMicrophoneDenied(page)
    await page.goto(APP_URL)
    await expect(page).toHaveTitle(/Anystring/)
    await expect(page.getByRole('button', { name: 'Standard E' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '1 E2' })).toBeVisible()
    await expect(page.getByRole('button', { name: '6 E4' })).toBeVisible()
  })

  test('tuning picker opens and lists presets', async ({ page }) => {
    await page.goto(APP_URL)
    await page.getByRole('button', { name: 'Standard E' }).click()
    const title = page.getByRole('heading', { name: 'Tunings', exact: true })
    const tunings = page.locator('.sheet').filter({ has: title })
    await expect(title).toBeVisible()
    await expect(tunings.getByRole('button', { name: 'Ukulele' })).toBeVisible()
    await expect(tunings.getByRole('button', { name: /^Drop D D2/ })).toBeVisible()
    await tunings.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(tunings).toBeHidden()
  })

  test('string gauges render above each note button', async ({ page }) => {
    await page.goto(APP_URL)
    await expect(page.locator('.string-gauge')).toHaveCount(6)
  })
})
