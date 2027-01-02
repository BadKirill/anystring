import { expect, test } from '@playwright/test'

import { APP_URL, stubMicrophone } from './helpers'

test('calibration updates both modes and survives a reload', async ({ page }) => {
  await stubMicrophone(page, 108)
  await page.goto(APP_URL)
  await expect(page.getByText('String 2 (A2): too low — tighten')).toBeVisible()
  const settings = page.getByRole('button', { name: 'Settings' })
  await settings.click()
  const a4 = page.getByRole('combobox', { name: 'Concert pitch (A4)' })
  await expect(a4).toHaveValue('440')
  await page.getByRole('button', { name: '432 Hz' }).click()
  await expect(a4).toHaveValue('432')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByText('A4 = 432 Hz')).toBeVisible()
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  await page.reload()
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  await page.getByRole('tab', { name: 'Chromatic' }).click()
  await expect(page.getByText('A2 · centered')).toBeVisible()
  await settings.click()
  await a4.selectOption('440')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByText(/A2 · .+ · flat — tune up/)).toBeVisible()
  await expect(page.getByText('A4 = 432 Hz')).toHaveCount(0)
})
