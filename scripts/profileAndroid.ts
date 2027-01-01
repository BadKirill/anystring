import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  profileInFocus,
  webViewRuntime,
  dischargeMWh,
  parseReport,
  validReport,
  cpuSample,
  deviceSnapshot,
  processLoad,
  profileRounds,
} from './deviceProfile.ts'

const app = 'com.badkirill.anystring.profile'
function adb(...args: string[]): string {
  return execFileSync('adb', args, { encoding: 'utf8', timeout: 15000 }).trim()
}
function sample(...args: string[]): string {
  try {
    return adb('shell', ...args)
  } catch {
    return ''
  }
}
function snapshot(emulator: boolean) {
  return deviceSnapshot(
    sample('dumpsys', 'battery'),
    sample('dumpsys', 'thermalservice'),
    emulator,
  )
}

async function readReport(pid: string, rounds: number) {
  const timeout = Date.now() + 30000 + rounds * 2000
  const focus = () => profileInFocus(sample('dumpsys window | grep mCurrentFocus'))
  const checks: (boolean | null)[] = []
  await sleep(2000)
  checks.push(focus())
  const ready = Date.now() + rounds * 1500
  while (Date.now() + 10000 < ready) {
    await sleep(10000)
    checks.push(focus())
  }
  await sleep(Math.max(0, ready - Date.now()))
  while (Date.now() < timeout) {
    await sleep(1000)
    const logs = adb(
      'logcat',
      '-d',
      '--pid=' + pid,
      '-s',
      'Capacitor/Console:I',
      'chromium:I',
    )
    const data = parseReport(logs, process.env.PROFILE_RUN)
    if (data) {
      checks.push(focus())
      return { data, checks }
    }
  }
  throw new Error('No device profile before timeout')
}

async function measure() {
  const rounds = profileRounds(process.env.PROFILE_ROUNDS)
  const emulator = sample('getprop', 'ro.kernel.qemu') === '1'
  const tickRate = Number(sample('getconf', 'CLK_TCK'))
  const provider = () => sample('dumpsys', 'webviewupdate')
  const initialProvider = provider()
  const before = snapshot(emulator)
  adb('shell', 'am', 'start', '-W', '-n', app + '/com.badkirill.anystring.MainActivity')
  const pid = adb('shell', 'pidof', '-s', app)
  if (!/^\d+$/.test(pid)) throw new Error('No profile process')
  const cpu = () => cpuSample(sample('cat', '/proc/' + pid + '/stat'))
  const first = cpu()
  const start = performance.now()
  const { data: raw, checks } = await readReport(pid, rounds)
  const last = cpu()
  const elapsedMs = performance.now() - start
  const after = snapshot(emulator)
  const result = {
    emulator,
    focusChecks: checks,
    webViewRuntime: webViewRuntime(initialProvider, provider()),
    api: sample('getprop', 'ro.build.version.sdk'),
    before,
    after,
    wholeDeviceMWh: dischargeMWh(before, after),
    hostProcessPercentOfCore: processLoad(first, last, tickRate, elapsedMs),
    cpuIntervalMs: Math.round(elapsedMs),
    webview: raw,
  }
  writeFileSync('coverage/profile/android.json', JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
  if (result.webViewRuntime.changed) throw new Error('WebView changed during the profile')
  if (checks.includes(false)) throw new Error('Another Android window held focus')
  if (!validReport(raw)) throw new Error('Invalid device profile')
}

try {
  await measure()
} finally {
  sample('am', 'force-stop', app)
}
