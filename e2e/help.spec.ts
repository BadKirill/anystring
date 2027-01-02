import { expect, test } from '@playwright/test'
import { APP_URL, stubMicrophone } from './helpers'

test('the quiet input prompt follows the microphone through both screens and Stop', async ({
  page,
}) => {
  await stubMicrophone(page, 110, 0.0002)
  await page.goto(APP_URL)
  const hint = page.getByText('Too quiet. Move closer to the mic.')
  await expect(hint).toBeVisible()
  await page.getByRole('tab', { name: 'Chromatic' }).click()
  await expect(hint).toBeVisible()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(hint).toHaveCount(0)
})
test('quiet input advice is localized with the tuner', async ({ page }) => {
  await stubMicrophone(page, 110, 0.0002)
  await page.addInitScript(() => {
    localStorage.setItem('anystring.v2.preferences', JSON.stringify({ locale: 'ru' }))
  })
  await page.goto(APP_URL)
  await expect(
    page.getByText('Тихо. Поднесите инструмент ближе к микрофону.'),
  ).toBeVisible()
})
