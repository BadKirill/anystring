import { expect, test } from '@playwright/test'

import { APP_URL, setTestTone, stubMicrophone } from './helpers'

const guitar = [
  ['E2', 82.41],
  ['A2', 110],
  ['D3', 146.83],
  ['G3', 196],
  ['B3', 246.94],
  ['E4', 329.63],
] as const

test('EC-guide-flow verifies all strings again and requires correction on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await stubMicrophone(page, 80)
  await page.goto(APP_URL)
  const start = page.getByRole('button', { name: 'Guided', exact: true })
  await expect(start).toBeVisible()
  await start.click()
  const status = page.locator('.guided-hint')
  await expect(status).toContainText('too low')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  for (const pass of ['Tune', 'Final check']) {
    await expect(status).toContainText(pass)
    await expect(page.locator('.string-check')).toHaveCount(0)
    if (pass === 'Final check') {
      await setTestTone(page, 80)
      await expect(status).toContainText('Retune')
    }
    for (const [index, [label, hz]] of guitar.entries()) {
      await expect(status).toContainText(`${String(index + 1)}/6 · ${label}`)
      await setTestTone(page, hz)
    }
  }
  await expect(status).toHaveText('All strings verified')
  await expect(page.locator('.string-check')).toHaveCount(6)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(start).toBeVisible()
  await expect(page.getByRole('button', { name: 'Auto' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})
test('EC-guide-help keeps local advice under the current target on a small phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await stubMicrophone(page, 110, 0.0002)
  await page.addInitScript(() => {
    localStorage.setItem('anystring.v2.preferences', JSON.stringify({ locale: 'ru' }))
  })
  await page.goto(APP_URL)
  await page.getByRole('button', { name: 'По шагам' }).click()
  const hint = page.locator('.guided-hint')
  await expect(hint).toContainText('Настройка · 1/6 · E2')
  await expect(hint).toContainText('Поднесите инструмент ближе к микрофону')
  await expect(hint).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: '1 E2' })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Отмена' })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Стоп' })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('EC-guide-help fits the header and controls with wide system text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await stubMicrophone(page, 80)
  await page.goto(APP_URL)
  await page.addStyleTag({ content: ':root { font-size: 19px; }' })
  const header = page.locator('.app-header')
  await expect(header.getByRole('button', { name: 'Standard E' })).toBeInViewport({
    ratio: 1,
  })
  await expect(header.getByRole('button', { name: 'Settings' })).toBeInViewport({
    ratio: 1,
  })
  await page.getByRole('button', { name: 'Guided' }).click()
  await expect(page.locator('.guided-hint')).toContainText('too low')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
