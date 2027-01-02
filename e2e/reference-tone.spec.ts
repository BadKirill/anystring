import { expect, test } from '@playwright/test'

import {
  APP_URL,
  referenceTonePlayCount,
  spyReferenceTone,
  stubMicrophone,
  stubMicrophoneDenied,
} from './helpers'

async function waitForTonePlays(page: import('@playwright/test').Page, min: number) {
  await expect
    .poll(async () => referenceTonePlayCount(page), { timeout: 5000 })
    .toBeGreaterThanOrEqual(min)
}

test.describe('reference tone playback', () => {
  test('plays a reference tone when tapping a string', async ({ page }) => {
    await spyReferenceTone(page)
    await page.goto(APP_URL)

    await expect.poll(async () => referenceTonePlayCount(page)).toBe(0)
    await page.getByRole('button', { name: '1 E2' }).click()
    await waitForTonePlays(page, 1)
  })

  test('plays a reference tone when picking a note in the editor', async ({ page }) => {
    await spyReferenceTone(page)
    await page.goto(APP_URL)

    const stringButton = page.getByRole('button', { name: '1 E2' })
    await stringButton.click()
    await waitForTonePlays(page, 1)

    await stringButton.click()
    await expect(page.getByRole('heading', { name: 'Choose note' })).toBeVisible()

    const beforePick = await referenceTonePlayCount(page)
    await page.getByRole('button', { name: 'A', exact: true }).click()
    await waitForTonePlays(page, beforePick + 1)
  })

  test('recovers a stalled foreground preview on the same tap', async ({ page }) => {
    await stubMicrophoneDenied(page)
    await spyReferenceTone(page)
    await page.goto(APP_URL)
    const contexts = await page.evaluateHandle(() => {
      const seen: { ctx: AudioContext; meter: AnalyserNode }[] = []
      window.AudioContext = class extends AudioContext {
        override createGain(): GainNode {
          const gain = super.createGain()
          const meter = this.createAnalyser()
          gain.connect(meter)
          if (!seen.some((entry) => entry.ctx === this)) seen.push({ ctx: this, meter })
          return gain
        }
      }
      return seen
    })
    await page.getByRole('button', { name: '1 E2' }).click()
    await waitForTonePlays(page, 1)
    await expect
      .poll(() => contexts.evaluate((all) => all.at(0)?.ctx.currentTime ?? 0))
      .toBeGreaterThan(0.35)
    await contexts.evaluate(async (all) => {
      const original = all.at(0)?.ctx
      if (!original) throw new Error('Missing first preview')
      await original.suspend()
      // Reproduce a WebView which still claims to run while rendering has stopped.
      Object.defineProperty(original, 'state', { configurable: true, value: 'running' })
    })
    await page.getByRole('button', { name: '2 A2' }).click()
    await expect
      .poll(() =>
        contexts.evaluate((all) => {
          const meter = all.at(1)?.meter
          if (!meter) return 0
          const samples = new Float32Array(meter.fftSize)
          meter.getFloatTimeDomainData(samples)
          return Math.max(...samples.map(Math.abs))
        }),
      )
      .toBeGreaterThan(0.001)
    await expect
      .poll(() => contexts.evaluate((all) => all.at(1)?.ctx.currentTime ?? 0))
      .toBeGreaterThan(0.35)
    const states = await contexts.evaluate((all) => {
      const stale = all.at(0)
      if (stale) Reflect.deleteProperty(stale.ctx, 'state')
      return all.map(({ ctx }) => ctx.state)
    })
    expect(states).toEqual(['closed', 'running'])
    await waitForTonePlays(page, 3)
    await contexts.dispose()
  })

  test('keeps listening UI stable while a reference tone plays', async ({ page }) => {
    await spyReferenceTone(page)
    await stubMicrophone(page, 110)
    await page.goto(APP_URL)

    await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()

    await page.getByRole('button', { name: '2 A2' }).click()
    await waitForTonePlays(page, 1)

    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()

    await expect(page.getByText(/String 2 \(A2\):|Play/)).toBeVisible()
  })
})
