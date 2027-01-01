import { writeFileSync } from 'node:fs'
import { chromium, webkit, devices, type Page } from '@playwright/test'
import { preview } from 'vite'
import { validReport, profileRounds } from './deviceProfile.ts'

async function activateSafari(page: Page, timeout: number) {
  await page.waitForSelector('html[data-activate], html[data-profile]', {
    timeout,
    state: 'attached',
  })
  if (await page.getAttribute('html', 'data-activate')) await page.mouse.click(2, 2)
}

const dir = process.argv[2]
const engine = process.argv[3]
const safari = engine === 'webkit'
const server = await preview({
  configFile: false,
  build: { outDir: dir },
  preview: { host: '127.0.0.1', port: 4198, strictPort: true },
})
try {
  const browser = await (safari ? webkit : chromium).launch({
    args: safari ? [] : ['--autoplay-policy=no-user-gesture-required'],
  })
  try {
    const page = await browser.newPage({
      ...devices[safari ? 'iPhone 15' : 'Pixel 7'],
      serviceWorkers: 'block',
    })
    if (engine === 'chromium-slow') {
      const client = await page.context().newCDPSession(page)
      await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    }
    page.on('pageerror', (e) => {
      console.error(e.message)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error(msg.text().slice(0, 140))
    })
    await page.goto('http://127.0.0.1:4198/')
    const timeout = 20000 + profileRounds(process.env.PROFILE_ROUNDS) * 2000
    if (safari) await activateSafari(page, timeout)
    await page.waitForSelector('html[data-profile]', { timeout, state: 'attached' })
    const data = await page.getAttribute('html', 'data-profile')
    if (!data) throw new Error('Missing report')
    writeFileSync('coverage/profile/' + engine + '.json', data + '\n')
    console.log(engine, data)
    if (!validReport(JSON.parse(data))) throw new Error('Invalid profile')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
