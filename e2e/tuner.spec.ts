import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { APP_URL, setTestTone, stubMicrophone, stubMicrophoneDenied } from './helpers'

const A2_HZ = 110
const A2_FLAT_HZ = 106
const A2_SHARP_HZ = 114

const E2_HZ = 82.41
const E2_FLAT_HZ = 80
const E2_SHARP_HZ = 85

test.describe('tuning with the microphone', () => {
  test('detects an in-tune string, then flat and sharp deviations', async ({ page }) => {
    await stubMicrophone(page, A2_HZ)
    await page.goto(APP_URL)

    await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
    await expect(
      page.getByRole('button', { name: '2 A2, in tune', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()

    await setTestTone(page, A2_FLAT_HZ)
    await expect(page.getByText('String 2 (A2): too low — tighten')).toBeVisible()
    await expect(
      page.getByRole('button', { name: '2 A2, in tune', exact: true }),
    ).toBeVisible()

    await setTestTone(page, A2_SHARP_HZ)
    await expect(page.getByText('String 2 (A2): too high — loosen')).toBeVisible()
  })

  test('tunes a low E2 string through flat, in-tune, and sharp', async ({ page }) => {
    await stubMicrophone(page, E2_FLAT_HZ)
    await page.goto(APP_URL)

    await page.getByRole('button', { name: '1 E2' }).click()
    await expect(page.getByText('String 1 (E2): too low — tighten')).toBeVisible()

    await setTestTone(page, E2_HZ)
    await expect(page.getByText('String 1 (E2): in tune')).toBeVisible()

    await setTestTone(page, E2_SHARP_HZ)
    await expect(page.getByText('String 1 (E2): too high — loosen')).toBeVisible()
  })

  test('targets only the manually selected string', async ({ page }) => {
    await stubMicrophone(page, A2_HZ)
    await page.goto(APP_URL)

    await page.getByRole('button', { name: '1 E2' }).click()
    await expect(page.getByText('Check which string you played')).toBeVisible()
    await expect(page.getByText(/loosen/)).toHaveCount(0)
    await page.getByRole('button', { name: 'Keep this target' }).click()
    await expect(page.getByText('String 1 (E2): too high — loosen')).toBeVisible()
    await setTestTone(page, 164.81)
    await expect(page.getByText('Check the octave')).toBeVisible()
    await page.getByRole('button', { name: 'Auto' }).click()
    await expect(page.getByText('Check the octave')).toHaveCount(0)
  })

  test('shows chromatic nearest-note guidance for the same tone', async ({ page }) => {
    const chromaticFlatHz = 107.5
    const chromaticSharpHz = 112.5

    await stubMicrophone(page, A2_HZ)
    await page.goto(APP_URL)

    await page.getByRole('tab', { name: 'Chromatic' }).click()
    await expect(page.getByText('A2 · centered')).toBeVisible()
    await expect(page.getByRole('button', { name: '1 E2' })).toHaveCount(0)

    await setTestTone(page, chromaticFlatHz)
    await expect(page.getByText(/A2 · .+ · flat — tune up/)).toBeVisible()

    await setTestTone(page, chromaticSharpHz)
    await expect(page.getByText(/A2 · .+ · sharp — tune down/)).toBeVisible()
  })

  test('tracks a quiet low E through the worklet and reaches B8 in chromatic mode', async ({
    page,
  }) => {
    await stubMicrophone(page, E2_HZ, 0.003)
    await page.goto(APP_URL)
    await expect(page.getByText('String 1 (E2): in tune')).toBeVisible()
    await page.getByRole('tab', { name: 'Chromatic' }).click()
    await setTestTone(page, 7902.13)
    await expect(page.getByText('B8 · centered')).toBeVisible()
  })

  test('tracks a soft bowed double bass E1 through the worklet', async ({ page }) => {
    const wav = readFileSync(
      'fixtures/recorded-strings/double-bass-BKCtbss_SusNV_E0_v1_rr1.wav',
    )
    await page.addInitScript((base64: string) => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext()
        const mic = context.createMediaStreamDestination()
        const source = context.createBufferSource()
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        source.buffer = await context.decodeAudioData(bytes.buffer)
        source.loop = true
        source.connect(mic)
        source.start()
        return mic.stream
      }
    }, wav.toString('base64'))
    await page.goto(APP_URL)
    await page.getByRole('tab', { name: 'Chromatic' }).click()
    await expect(page.getByText('E1 · centered')).toBeVisible()
  })

  test('clears the in-tune check when the preset changes', async ({ page }) => {
    await stubMicrophone(page, A2_HZ)
    await page.goto(APP_URL)
    await expect(
      page.getByRole('button', { name: '2 A2, in tune', exact: true }),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Standard E' }).click()
    await page.getByRole('button', { name: 'D2 A2 D3 G3 B3 E4' }).click()

    await expect(page.getByRole('button', { name: 'Drop D' })).toBeVisible()
    await expect(page.getByRole('button', { name: '2 A2', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '1 D2', exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: '2 A2, in tune', exact: true }),
    ).toHaveCount(0)
  })

  test('shows an error when microphone access is denied', async ({ page }) => {
    await stubMicrophoneDenied(page)
    await page.goto(APP_URL)

    await expect(page.getByText(/Microphone access denied/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  })
})

test('releases the live indicator after sustained ten-cent drift while preserving the string check', async ({
  page,
}) => {
  await stubMicrophone(page, A2_HZ)
  await page.goto(APP_URL)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  await page.waitForTimeout(350)
  await setTestTone(page, A2_HZ * 2 ** (10 / 1200))
  await expect(page.getByText('String 2 (A2): too high — loosen')).toBeVisible()
  await expect(
    page.getByRole('button', { name: '2 A2, in tune', exact: true }),
  ).toBeVisible()
})

test('keeps an ambiguous string stable and follows a clear new target', async ({
  page,
}) => {
  await stubMicrophone(page, E2_HZ * 2 ** (245 / 1200))
  await page.goto(APP_URL)
  const first = page.getByText('String 1 (E2): too high — loosen')
  await expect(first).toBeVisible()
  await setTestTone(page, E2_HZ * 2 ** (255 / 1200))
  // Let the worklet replace all five readings in the median history.
  await page.waitForTimeout(750)
  await expect(first).toBeVisible()
  await setTestTone(page, A2_HZ)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
})

test('EC-needle-motion settles within a normal audio hop and respects reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await stubMicrophone(page, A2_FLAT_HZ)
  await page.goto(APP_URL)
  const needle = page.locator('.gauge line[stroke-linecap="round"]')
  await expect(page.locator('.hint')).toContainText('too low')
  await expect(needle).toHaveCSS('transition-duration', '0.08s')
  await expect(needle).toHaveCSS('transition-property', 'transform')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(needle).toHaveCSS('transition-duration', '0s')
  await setTestTone(page, A2_SHARP_HZ)
  await expect(page.locator('.hint')).toContainText('too high')
  await expect(needle).toHaveCSS('transition-duration', '0s')
  expect(
    await needle.evaluate(
      (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).b,
    ),
  ).toBeGreaterThan(0)
})

test('EC-needle-layer keeps the transform ready between readings only during active motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await stubMicrophone(page, A2_FLAT_HZ)
  await page.goto(APP_URL)
  const needle = page.locator('.gauge-needle')
  await expect(page.locator('.hint')).toContainText('too low')
  await expect(needle).toHaveCSS('will-change', 'transform')
  await setTestTone(page, A2_SHARP_HZ)
  await expect(page.locator('.hint')).toContainText('too high')
  await expect(needle).toHaveCSS('will-change', 'transform')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(needle).toHaveCSS('will-change', 'auto')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(needle).toHaveCSS('will-change', 'transform')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(needle).toHaveCSS('will-change', 'auto')
})

test('EC-needle-still waits for motion and stays ready through a return to center', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await stubMicrophone(page, A2_HZ)
  await page.goto(APP_URL)
  const needle = page.locator('.gauge-needle')
  const hint = page.locator('.hint')
  await expect(hint).toContainText('(A2): in tune')
  await expect(needle).toHaveCSS('will-change', 'auto')
  await setTestTone(page, A2_SHARP_HZ)
  await expect(hint).toContainText('too high')
  await expect(needle).toHaveCSS('will-change', 'transform')
  await setTestTone(page, A2_HZ)
  await expect(hint).toContainText('(A2): in tune')
  await expect(needle).toHaveCSS('will-change', 'transform')
})
