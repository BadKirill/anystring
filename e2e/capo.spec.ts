import { test, expect } from '@playwright/test'
import { APP_URL, stubMicrophone } from './helpers'

test('capo on a standard guitar updates sounding targets without replacing the preset', async ({
  page,
}) => {
  await stubMicrophone(page, 92.4986)
  await page.goto(APP_URL)
  await page.getByRole('button', { name: 'Standard E' }).click()
  await page.getByRole('combobox', { name: 'Capo' }).selectOption('2')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByText('String 1 (F#2): in tune')).toBeVisible()
  await expect(page.getByRole('button', { name: '6 F#4' })).toBeVisible()
  await page.getByRole('button', { name: 'Standard E · Capo 2' }).click()
  await page.getByRole('combobox', { name: 'Capo' }).selectOption('0')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('button', { name: '1 E2', exact: true })).toBeVisible()
})
