import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { PRIVACY_POLICY_VERSION } from '../src/storage/privacyNotice'
import {
  APP_URL,
  seedActiveTuning,
  setTestTone,
  simulateBackground,
  stubLongBackground,
  stubMicrophone,
  stubMicrophoneDenied,
} from './helpers'

interface Signal {
  type: string
  payload: Record<string, string>
  sessionID: string
  isTestMode: boolean
}

// Isolate the fake ingest ID from the shared Playwright server and every other spec.
test.describe.configure({ mode: 'default' })
let server: ViteDevServer
let url: string
test.beforeAll(async () => {
  server = await createServer({
    define: { __TELEMETRY_APP_ID__: JSON.stringify('playwright') },
    cacheDir: 'node_modules/.vite-attempt-' + String(process.pid),
    server: { host: '127.0.0.1', port: 0 },
  })
  await server.listen()
  const origin = server.resolvedUrls?.local[0]
  if (!origin) throw new Error('Missing local origin')
  url = new URL(APP_URL, origin).href
})
test.afterAll(async () => {
  await server.close()
})

async function capture(page: Page, accepted = true) {
  const events: Signal[] = []
  await page.route('https://nom.telemetrydeck.com/**', async (route) => {
    if (route.request().method() === 'POST') {
      events.push(...(JSON.parse(route.request().postData() ?? '[]') as Signal[]))
    }
    await route.fulfill({ status: 200, body: '{}' })
  })
  if (accepted)
    await page.addInitScript((policy) => {
      localStorage.setItem('anystring.v2.privacyAccepted', policy)
    }, PRIVACY_POLICY_VERSION)
  await page.goto(url)
  return (type: string) => events.filter((e) => e.type === type)
}

test('guitar to bass splits the attempt and preserves the legacy result on the wire', async ({
  page,
}) => {
  await stubMicrophone(page, 110)
  const sent = await capture(page)
  await expect.poll(() => sent('tuning.v2.stable')).toHaveLength(1)
  await page.getByRole('button', { name: 'Standard E' }).click()
  await page.getByRole('button', { name: 'Bass', exact: true }).click()
  await page.getByRole('button', { name: /^Standard \(4-string\)/ }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect.poll(() => sent('tuning.v2.end')).toHaveLength(2)
  const ends = sent('tuning.v2.end')
  expect(new Set(ends.map((e) => e.payload.attemptId)).size).toBe(2)
  expect(new Set(ends.map((e) => e.sessionID)).size).toBe(1)
  expect(ends.find((e) => e.payload.instrument === 'guitar')).toMatchObject({
    isTestMode: true,
    payload: { platform: 'web', outcome: 'stable', reason: 'context', origin: 'auto' },
  })
  expect(ends.find((e) => e.payload.instrument === 'bass')?.payload).toMatchObject({
    reason: 'stop',
    origin: 'context',
  })
  expect(sent('tuning.v2.stable').map((e) => e.payload.instrument)).toEqual(['guitar'])
  await expect
    .poll(() => sent('session.end').map((e) => e.payload))
    .toMatchObject([{ instrument: 'bass', inTune: 'true' }])
})

test('waits for consent, rebuilds after background and drops the open attempt on opt-out', async ({
  page,
}) => {
  await stubMicrophone(page, 110)
  await stubLongBackground(page)
  const sent = await capture(page, false)
  await expect(page.getByText('String 2 (A2): in tune')).toBeVisible()
  expect(sent('tuning.v2.start')).toEqual([])
  await page.getByRole('button', { name: "I've read and agree" }).click()
  await expect.poll(() => sent('tuning.v2.stable')).toHaveLength(1)
  await simulateBackground(page, 600000)
  await expect.poll(() => sent('tuning.v2.stable')).toHaveLength(2)
  expect(sent('tuning.v2.start').map((e) => e.payload.origin)).toEqual([
    'consent',
    'restart',
  ])
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Usage statistics' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: 'Start tuning' })).toBeVisible()
  expect(sent('tuning.v2.end').map((e) => e.payload.reason)).toEqual(['background'])
  expect(sent('session.end')).toHaveLength(1)
})

test('denial is an error outside the successful capture funnel', async ({ page }) => {
  await stubMicrophoneDenied(page)
  const sent = await capture(page)
  await expect
    .poll(() => sent('tuning.v2.error').map((e) => e.payload.failure))
    .toEqual(['permission-denied'])
  expect(sent('tuning.v2.start')).toEqual([])
  expect(sent('tuning.v2.end')).toEqual([])
})

test('silent autostart stays inactive and only fresh string targets complete after restart', async ({
  page,
}) => {
  await seedActiveTuning(page, {
    id: 'custom-private',
    name: 'Private tuning',
    instrument: 'guitar',
    strings: [{ pitch: { note: 'A', octave: 2 } }, { pitch: { note: 'E', octave: 2 } }],
  })
  await stubMicrophone(page, 0)
  const sent = await capture(page)
  const stop = page.getByRole('button', { name: 'Stop' })
  await stop.click()
  await expect
    .poll(() => sent('tuning.v2.end').map((e) => e.payload.outcome))
    .toEqual(['no-signal'])
  expect(sent('tuning.v2.signal')).toHaveLength(0)
  await setTestTone(page, 110)
  await page.getByRole('button', { name: 'Start tuning' }).click()
  await expect.poll(() => sent('tuning.v2.stable')).toHaveLength(1)
  expect(sent('tuning.v2.complete')).toHaveLength(0)
  await setTestTone(page, 82.407)
  await expect.poll(() => sent('tuning.v2.complete')).toHaveLength(1)
  await page.getByRole('tab', { name: 'Chromatic' }).click()
  await expect.poll(() => sent('tuning.v2.stable')).toHaveLength(2)
  await stop.click()
  await expect.poll(() => sent('tuning.v2.end')).toHaveLength(3)
  const ends = sent('tuning.v2.end')
  expect(ends.find((e) => e.payload.origin === 'user')?.payload).toMatchObject({
    outcome: 'complete',
    reason: 'context',
  })
  expect(ends.find((e) => e.payload.mode === 'chromatic')?.payload.outcome).toBe('stable')
  expect(sent('tuning.v2.complete')).toHaveLength(1)
  expect(new Set(ends.map((e) => e.payload.attemptId)).size).toBe(3)
  expect(JSON.stringify(ends)).not.toMatch(
    /Private tuning|custom-private|frequency|cents|samples|clarity/,
  )
})
