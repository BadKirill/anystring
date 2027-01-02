import { expect, test } from '@playwright/test'

import {
  APP_URL,
  stubMicrophone,
  stubMicrophoneDenied,
  stubMicrophoneMissing,
  stubMicrophoneUnavailable,
} from './helpers'

declare global {
  interface Window {
    __blockCapture?: boolean
  }
}

test.describe('microphone permission and hardware errors', () => {
  test('shows denied copy and allows retry after Start', async ({ page }) => {
    await stubMicrophoneDenied(page)
    await page.addInitScript(() => {
      const media = navigator.mediaDevices
      const request = media.getUserMedia.bind(media)
      media.getUserMedia = (constraints) => {
        const counted = window as Window & { __gumCalls?: number }
        counted.__gumCalls = (counted.__gumCalls ?? 0) + 1
        return request(constraints)
      }
    })
    await page.goto(APP_URL)

    await expect(
      page.getByText('Microphone access denied. Allow it in settings and retry.'),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
    await page.waitForTimeout(400)
    const callsAfterError = await page.evaluate(
      () => (window as Window & { __gumCalls?: number }).__gumCalls ?? 0,
    )
    expect(callsAfterError).toBeLessThanOrEqual(2)

    await page.getByRole('button', { name: 'Start tuning' }).click()
    await expect(
      page.getByText('Microphone access denied. Allow it in settings and retry.'),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  })

  test('shows missing-microphone copy when no device is found', async ({ page }) => {
    await stubMicrophoneMissing(page)
    await page.goto(APP_URL)

    await expect(page.getByText('No microphone found on this device.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  })

  test('shows unavailable copy for other getUserMedia failures', async ({ page }) => {
    await stubMicrophoneUnavailable(page)
    await page.goto(APP_URL)

    await expect(page.getByText('Microphone is unavailable.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  })

  test('shows a possible busy mic independently from other failures', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('busy', 'NotReadableError'))
    })
    await page.goto(APP_URL)
    await expect(page.getByRole('alert')).toHaveText(
      'Microphone may be busy. Close other audio apps and retry.',
    )
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  })

  test('a stalled worklet retries once and manual Start can recover', async ({
    page,
  }) => {
    await stubMicrophone(page, 110)
    await page.addInitScript(() => {
      window.__blockCapture = true
      window.AudioWorkletNode = class extends AudioWorkletNode {
        constructor(
          context: BaseAudioContext,
          name: string,
          options?: AudioWorkletNodeOptions,
        ) {
          super(context, name, options)
          // StrictMode may dispose an initial graph before it starts listening.
          if (name === 'capture-processor' && window.__blockCapture) this.port.close()
        }
      }
    })
    await page.goto(APP_URL)
    await expect(page.getByRole('alert')).toHaveText(
      'Microphone stopped. Tap “Start tuning” to retry.',
      { timeout: 12000 },
    )
    await page.evaluate(() => {
      window.__blockCapture = false
    })
    await page.getByRole('button', { name: 'Start tuning' }).click()
    await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  })

  test('recovers to listening when the mic becomes available on retry', async ({
    page,
  }) => {
    await stubMicrophoneDenied(page)
    await page.goto(APP_URL)
    await expect(page.getByText(/Microphone access denied/)).toBeVisible()

    await stubMicrophone(page, 110)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
    await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  })
})
