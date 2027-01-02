import { test, expect } from '@playwright/test'
import { APP_URL, stubMicrophone, setTestTone } from './helpers'
test('intonation needs three separate notes and a repeat for a verdict', async ({
  page,
}) => {
  await stubMicrophone(page, 0)
  await page.goto(APP_URL)
  await page.getByRole('button', { name: 'Standard E' }).click()
  await page.getByRole('button', { name: 'Intonation', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '2 A2' }).click()
  for (const run of [1, 2]) {
    await setTestTone(page, 110)
    await expect(dialog.getByText('Mute the string', { exact: true })).toBeVisible()
    await setTestTone(page, 0)
    await expect(dialog.getByText('Natural harmonic', { exact: true })).toBeVisible()
    await setTestTone(page, 220)
    await expect(dialog.getByText('Mute the string', { exact: true })).toBeVisible()
    await setTestTone(page, 0)
    await expect(dialog.getByText('Fretted note', { exact: true })).toBeVisible()
    await setTestTone(page, 221.6)
    await expect(dialog.getByRole('status').getByText(/\+1[12]\.\d ¢/)).toBeVisible()
    if (run === 1) {
      await setTestTone(page, 0)
      await dialog.getByRole('button', { name: 'Repeat check' }).click()
    }
  }
  await expect(dialog.getByText('Sharp at fret 12', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

test('intonation checks open strings without changing the temporary capo', async ({
  page,
}) => {
  await stubMicrophone(page, 0)
  await page.goto(APP_URL)
  await page.getByRole('button', { name: 'Standard E' }).click()
  await page.getByRole('combobox', { name: 'Capo' }).selectOption('2')
  await page.getByRole('button', { name: 'Intonation', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Remove the capo/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: '1 E2' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('button', { name: '1 F#2' })).toBeVisible()
})
