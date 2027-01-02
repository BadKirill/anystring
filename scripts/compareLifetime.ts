import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Page } from '@playwright/test'
import { preview } from 'vite'
import {
  CYCLES,
  INTERVAL,
  compareLifetime,
  lifetimeSummary,
  type BassTake,
  type LifetimeRun,
} from './lifetimeMetrics.ts'
import { checkpoint, installProbe, installFrames, countAudio } from './lifetimeProbe.ts'

const [root, output] = process.argv.slice(2)
const port = 41987
const url = 'http://127.0.0.1:' + String(port) + '/'

async function cycle(page: Page) {
  const start = page.getByRole('button', { name: 'Start tuning', exact: true })
  const stop = page.getByRole('button', { name: 'Stop', exact: true })
  const before = await page.evaluate(() => ({
    capture: window.lifetime.capture,
    played: window.lifetime.played,
  }))
  await start.click()
  await stop.waitFor()
  await page.waitForFunction((n) => window.lifetime.capture > n, before.capture)
  for (const name of ['Chromatic', 'Strings']) {
    const tab = page.getByRole('tab', { name })
    await tab.click()
    await page.getByRole('tab', { name, selected: true }).waitFor()
  }
  await page.locator('.string-button').first().click()
  await page.waitForFunction((n) => window.lifetime.played > n, before.played)
  const resume = await page.evaluate(() => {
    const { capture, played } = window.lifetime
    window.lifetime.interrupt()
    return { capture, played }
  })
  await page.waitForFunction((n) => window.lifetime.capture > n, resume.capture)
  await stop.waitFor()
  await page.locator('.string-button').nth(1).click()
  await page.waitForFunction((n) => window.lifetime.played > n, resume.played)
  await stop.click()
  await start.waitFor()
}

function readAudio(dir: string) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.wav.json'))
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as BassTake)
}

async function monitor(page: Page, variant: string) {
  const dir = join(output, variant)
  const run: LifetimeRun = {
    frames: [],
    gaps: [],
    checkpoints: [],
    audio: readAudio(dir),
  }
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(9000)
  await page.route('**/*', (route) =>
    route.request().url().startsWith(url) ? route.continue() : route.abort(),
  )
  await page.addInitScript(installProbe)
  await page.addInitScript(countAudio)
  await page.addInitScript(installFrames)
  const cdp = await page.context().newCDPSession(page)
  try {
    await page.goto(url)
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await cycle(page)
    run.checkpoints.push(await checkpoint(page, cdp, 0))
    for (let index = 1; index <= CYCLES; index++) {
      if (index % INTERVAL === 1)
        await page.evaluate((start) => window.sampleLifetimeFrames(start), index)
      await cycle(page)
      if (index % INTERVAL !== 0) continue
      const batch = await page.evaluate(() => window.sampleLifetimeFrames(null))
      run.frames.push(...batch.frames)
      run.gaps.push(...batch.gaps)
      const row = await checkpoint(page, cdp, index)
      console.log(variant, row)
      run.checkpoints.push(row)
      if (errors.length) throw new Error(errors.join('\n'))
    }
    return run
  } catch (error) {
    await page.screenshot({ path: join(dir, 'failure.png') })
    throw error
  } finally {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, errors }, null, 2))
  }
}

async function measure(variant: string) {
  const server = await preview({
    configFile: false,
    build: { outDir: join(root, variant, 'dist') },
    preview: { host: '127.0.0.1', port, strictPort: true },
  })
  try {
    const browser = await chromium.launch({
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio',
      ],
    })
    try {
      appendFileSync(
        join(output, 'revisions.txt'),
        variant + ' Chromium ' + browser.version() + '\n',
      )
      const page = await browser.newPage({
        viewport: { width: 400, height: 850 },
        locale: 'en-US',
        serviceWorkers: 'block',
      })
      return await monitor(page, variant)
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}

try {
  const base = await measure('base')
  const head = await measure('head')
  const result = compareLifetime(base, head)
  writeFileSync(join(output, 'comparison.json'), JSON.stringify(result, null, 2))
  const markdown = lifetimeSummary(base, head, result)
  writeFileSync(join(output, 'summary.md'), markdown)
  console.log(markdown)
  if (result.failures.length)
    throw new Error('Lifetime regression in ' + result.failures.join(', '))
} catch (error) {
  writeFileSync(join(output, 'failure.txt'), String(error))
  throw error
}
