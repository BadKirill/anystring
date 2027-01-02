import { expect, test } from '@playwright/test'
import { APP_URL, stubMicrophone } from './helpers'

test('pitch worker owns a single mic session and terminates on Stop', async ({
  page,
}) => {
  await stubMicrophone(page, 110)
  const opening = page.waitForEvent('worker', {
    predicate: (w) => w.url().includes('pitchWorker'),
    timeout: 5000,
  })
  await page.goto(APP_URL)
  const worker = await opening
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  const close = worker.waitForEvent('close')
  await page.getByRole('button', { name: 'Stop' }).click()
  await close
  const next = page.waitForEvent('worker', {
    predicate: (w) => w.url().includes('pitchWorker'),
  })
  await page.getByRole('button', { name: 'Start tuning' }).click()
  expect(await next).not.toBe(worker)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
})
test('blocked worker still tunes via the local fallback', async ({ page }) => {
  await stubMicrophone(page, 110)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', { value: undefined })
  })
  await page.goto(APP_URL)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
})
