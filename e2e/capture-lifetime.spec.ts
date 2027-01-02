import { expect, test } from '@playwright/test'

import { APP_URL } from './helpers'

declare global {
  interface Window {
    __captureResources: () => { live: number; open: number; waiting: boolean }
    __releaseCapture: () => void
  }
}

test('cancelling a pending worklet releases capture before a new start', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const input = new AudioContext()
    const tracks: MediaStreamTrack[] = []
    const captures: AudioContext[] = []
    navigator.mediaDevices.getUserMedia = () => {
      const { stream } = input.createMediaStreamDestination()
      tracks.push(...stream.getTracks())
      return Promise.resolve(stream)
    }

    let waiting = false
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        captures.push(this)
        if (captures.length !== 1) return
        this.audioWorklet.addModule = () =>
          new Promise<void>((resolve) => {
            waiting = true
            window.__releaseCapture = () => {
              waiting = false
              resolve()
            }
          })
      }
    }
    window.__captureResources = () => ({
      live: tracks.filter((track) => track.readyState === 'live').length,
      open: captures.filter((ctx) => ctx.state !== 'closed').length,
      waiting,
    })
  })
  await page.goto(APP_URL)
  const resources = () => page.evaluate(() => window.__captureResources())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect.poll(resources).toEqual({ live: 1, open: 1, waiting: true })
  await button('Cancel').click()
  await expect.poll(resources).toEqual({ live: 0, open: 0, waiting: true })
  await button('Start tuning').click()
  await expect(button('Stop')).toBeVisible()
  await page.evaluate(() => {
    window.__releaseCapture()
  })
  await expect.poll(resources).toEqual({ live: 1, open: 1, waiting: false })
  await button('Stop').click()
  await expect.poll(resources).toEqual({ live: 0, open: 0, waiting: false })
})
