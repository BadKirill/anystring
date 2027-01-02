import { expect, test, type Locator } from '@playwright/test'

import {
  APP_URL,
  EIGHT_STRING_TUNING,
  seedActiveTuning,
  setTestTone,
  simulateAppResume,
  stubMicrophone,
} from './helpers'

async function itemTops(locator: Locator): Promise<number[]> {
  return locator.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
  )
}

async function listOverflows(locator: Locator): Promise<boolean> {
  return locator.evaluate((node) => node.scrollWidth > node.clientWidth + 1)
}

async function isFullyInRow(row: Locator, name: string): Promise<boolean> {
  return row
    .page()
    .getByRole('button', { name })
    .evaluate((button) => {
      const rail = button.closest('.string-list')
      if (!(rail instanceof HTMLElement)) {
        return false
      }
      const buttonBox = button.getBoundingClientRect()
      const railBox = rail.getBoundingClientRect()
      return buttonBox.left >= railBox.left - 1 && buttonBox.right <= railBox.right + 1
    })
}

test.describe('string row overflow', () => {
  test('EC-rail-viewport follows the active string horizontally without moving the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 600 })
    await stubMicrophone(page, 329.63)
    await page.goto(APP_URL)
    const row = page.locator('.string-list')
    await expect(page.locator('.string-active')).toHaveAccessibleName(/^6 E4/)
    expect(await isFullyInRow(row, '6 E4')).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await setTestTone(page, 82.41)
    await expect(page.locator('.string-active')).toHaveAccessibleName(/^1 E2/)
    expect(await isFullyInRow(row, '1 E2')).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('keeps a full-height tuner pane with bottom-aligned strings after changing tabs', async ({
    page,
  }) => {
    const height = 1100
    await page.setViewportSize({ width: 412, height })
    await stubMicrophone(page, 110)
    await page.goto(APP_URL)
    await page.getByRole('tab', { name: 'Chromatic' }).click()
    await page.getByRole('tab', { name: 'Strings' }).click()

    const pane = page.locator('.layout-primary')
    await expect(pane.getByRole('button', { name: 'Stop' })).toBeVisible()
    await expect(pane.getByRole('button', { name: '1 E2' })).toBeVisible()
    const bottom = (node: Element) => node.getBoundingClientRect().bottom
    const railBottom = await page.locator('.string-rail').evaluate(bottom)
    expect(await pane.evaluate(bottom)).toBe(railBottom)
    const padding = await page
      .locator('.app')
      .evaluate((node) => parseFloat(getComputedStyle(node).paddingBottom))
    expect(railBottom + padding).toBeCloseTo(height, 0)
  })

  test('keeps six strings in one unscrollable row', async ({ page }) => {
    await page.goto(APP_URL)
    const row = page.locator('.string-list')
    await expect(page.locator('.string-item')).toHaveCount(6)
    expect(new Set(await itemTops(page.locator('.string-item'))).size).toBe(1)
    expect(await listOverflows(row)).toBe(false)
    await expect(page.getByRole('slider')).toHaveCount(0)
  })

  test('keeps eight strings on one row and scrolls the rest into view', async ({
    page,
  }) => {
    await seedActiveTuning(page, EIGHT_STRING_TUNING)
    await page.goto(APP_URL)

    const row = page.locator('.string-list')
    await expect(page.locator('.string-item')).toHaveCount(8)
    expect(new Set(await itemTops(page.locator('.string-item'))).size).toBe(1)
    expect(await listOverflows(row)).toBe(true)
    await expect(page.getByRole('button', { name: '1 F#1' })).toBeVisible()
    expect(await isFullyInRow(row, '8 E4')).toBe(false)
    await expect(page.getByRole('slider')).toHaveCount(0)

    await row.evaluate((node) => {
      node.scrollLeft = node.scrollWidth
    })
    await expect.poll(async () => isFullyInRow(row, '8 E4')).toBe(true)
  })

  test('keeps swipe scrolling after the app returns from the background', async ({
    page,
  }) => {
    await seedActiveTuning(page, EIGHT_STRING_TUNING)
    await page.addInitScript(() => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'hidden') {
          return
        }
        for (const node of Array.from(document.querySelectorAll('.string-list'))) {
          if (node instanceof HTMLElement) {
            node.style.overflowX = 'hidden'
          }
        }
      })
    })
    await page.goto(APP_URL)

    const row = page.locator('.string-list')
    expect(await listOverflows(row)).toBe(true)
    expect(await isFullyInRow(row, '8 E4')).toBe(false)

    await simulateAppResume(page)
    expect(await row.evaluate((node) => getComputedStyle(node).overflowX)).toBe('auto')

    await row.evaluate((node) => {
      node.scrollLeft = node.scrollWidth
    })
    await expect.poll(async () => isFullyInRow(row, '8 E4')).toBe(true)
  })
})

test('EC-rail-check keeps the string buttons and notes in place on the first tuning check', async ({
  page,
}) => {
  await page.setViewportSize({ width: 411, height: 915 })
  await stubMicrophone(page, 106)
  await page.goto(APP_URL)
  await expect(page.locator('.hint')).toContainText('too low')
  const check = page.locator('.string-check')
  await expect(check).toHaveCount(0)
  const geometry = () =>
    page.locator('.string-button, .string-note').evaluateAll((nodes) =>
      nodes.map((node) => {
        const { top, height } = node.getBoundingClientRect()
        return { top, height }
      }),
    )
  const before = await geometry()
  await setTestTone(page, 110)
  const locked = page.getByRole('button', { name: '2 A2, in tune', exact: true })
  await expect(locked).toBeVisible()
  await expect(locked.locator('.string-check')).toBeVisible()
  expect(await geometry()).toEqual(before)
})
