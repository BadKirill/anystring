import { expect, test } from '@playwright/test'

import { APP_URL } from './helpers'

test('a faint A2 follows a quiet room through the microphone pipeline', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      const context = new AudioContext()
      const mic = context.createMediaStreamDestination()
      const source = context.createBufferSource()
      const rate = context.sampleRate
      const buffer = context.createBuffer(1, 3 * rate, rate)
      const samples = buffer.getChannelData(0)
      let seed = 0x61fa
      for (let i = 0; i < samples.length; i += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const ambient = (seed / 0x100000000 - 0.5) * 0.00006
        const phase = (2 * Math.PI * 110 * i) / rate
        const note = 0.00032 * (Math.sin(phase) + 0.45 * Math.sin(2 * phase))
        samples[i] = ambient + (i < rate ? 0 : note)
      }
      source.buffer = buffer
      source.loop = true
      source.connect(mic)
      source.start()
      return Promise.resolve(mic.stream)
    }
  })
  await page.goto(APP_URL)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
})
