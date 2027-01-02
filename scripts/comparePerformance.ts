import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, devices, type CDPSession, type Page } from '@playwright/test'
import { preview } from 'vite'
import { profileRounds } from './deviceProfile.ts'
import { compareRuns, performanceRun, rendererShare } from './playbackMetrics.ts'

const [root, output] = process.argv.slice(2)
const rounds = profileRounds(process.env.PROFILE_ROUNDS)
const port = 4197

async function renderers(cdp: CDPSession) {
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
  return processInfo.filter((entry) => entry.type.toLowerCase() === 'renderer')
}

async function measure(page: Page, cdp: CDPSession, variant: string, name: string) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('http://127.0.0.1:' + String(port) + '/')
  const before = await renderers(cdp)
  const start = performance.now()
  await page.waitForSelector('html[data-profile]', {
    state: 'attached',
    timeout: 20000 + rounds * 2000,
  })
  const after = await renderers(cdp)
  const cpuIntervalMs = performance.now() - start
  const raw: unknown = JSON.parse(
    (await page.getAttribute('html', 'data-profile')) ?? 'null',
  )
  const data = { before, after, cpuIntervalMs, raw, errors }
  writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2) + '\n')
  if (errors.length) throw new Error('Uncaught exception during ' + name)
  const cpu = rendererShare(before, after, cpuIntervalMs)
  return performanceRun(raw, variant, rounds, cpu)
}

async function play(variant: 'base' | 'head', index: number) {
  const name = variant + '-' + String(index)
  const server = await preview({
    configFile: false,
    build: { outDir: join(root, variant, 'dist') },
    preview: { host: '127.0.0.1', port, strictPort: true },
  })
  try {
    const browser = await chromium.launch({
      args: ['--autoplay-policy=no-user-gesture-required'],
    })
    try {
      appendFileSync(
        join(output, 'revisions.txt'),
        name + ' Chromium ' + browser.version() + '\n',
      )
      const page = await browser.newPage({
        ...devices['Pixel 7'],
        serviceWorkers: 'block',
      })
      return await measure(page, await browser.newBrowserCDPSession(), variant, name)
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}

try {
  const a = await play('base', 1)
  const b = await play('head', 1)
  const c = await play('head', 2)
  const d = await play('base', 2)
  const { markdown, failures } = compareRuns([a, d], [b, c])
  writeFileSync(join(output, 'summary.md'), markdown)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
  console.log(markdown)
  if (failures.length) throw new Error('Playback regressions in ' + failures.join(', '))
} catch (error) {
  writeFileSync(join(output, 'failure.txt'), String(error) + '\n')
  throw error
}
