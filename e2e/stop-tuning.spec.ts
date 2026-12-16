import { expect, test } from '@playwright/test'

import { APP_URL, setTestTone, stubMicrophone } from './helpers'

test('stop tuning updates the button immediately', async ({ page }) => {
  await stubMicrophone(page, 110)
  await page.goto(APP_URL)

  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  await page.waitForTimeout(400)
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
})

test('restart shows the new string without flashing the previous note as tuned', async ({
  page,
}) => {
  await stubMicrophone(page, 82.4069)
  await page.goto(APP_URL)

  const oldHint = page.getByText('String 1 (E2): in tune', { exact: true })
  await expect(oldHint).toBeVisible()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(oldHint).toBeHidden()
  await setTestTone(page, 110)

  await page.evaluate(() => {
    document.documentElement.dataset.staleRestartHint = 'no'
    const observe = new MutationObserver(() => {
      if (document.querySelector('.hint')?.textContent === 'String 1 (E2): in tune') {
        document.documentElement.dataset.staleRestartHint = 'yes'
      }
    })
    observe.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })

  await page.getByRole('button', { name: 'Start tuning' }).click()
  await expect(page.getByText('String 2 (A2): in tune', { exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-stale-restart-hint', 'no')
})
