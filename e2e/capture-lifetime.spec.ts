import { expect, test } from '@playwright/test'

import { APP_URL, stubMicrophone, setTestTone } from './helpers'

declare global {
  interface Window {
    __captureResources: () => { live: number; open: number; waiting: boolean }
    __releaseCapture: () => void
    __cadence: { opens: number; idle: boolean; beats: number }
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

test('EC-idle-wake survives several silent heartbeats and recognises the first note on the original graph', async ({
  page,
}) => {
  await stubMicrophone(page, 0)
  await page.addInitScript(() => {
    const cadence: Window['__cadence'] = { opens: 0, idle: false, beats: 0 }
    window.__cadence = cadence
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(
        context: BaseAudioContext,
        name: string,
        options?: AudioWorkletNodeOptions,
      ) {
        super(context, name, options)
        if (name !== 'capture-processor') return
        cadence.opens++
        this.port.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
          if (typeof data === 'string') cadence.idle = data === 'idle'
          else if (cadence.idle) cadence.beats++
        })
      }
    }
  })
  await page.goto(APP_URL)
  const cadence = () => page.evaluate(() => window.__cadence)
  await expect
    .poll(async () => (await cadence()).beats, { timeout: 10000 })
    .toBeGreaterThanOrEqual(5)
  expect(await cadence()).toMatchObject({ opens: 1, idle: true })
  await setTestTone(page, 110)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  expect(await cadence()).toMatchObject({ opens: 1, idle: false })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
})
