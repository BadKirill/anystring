import { describe, it, expect } from 'vitest'
import {
  summarizeGaps,
  profileInFocus,
  webViewRuntime,
  dischargeMWh,
  parseReport,
  validReport,
  cpuSample,
  processLoad,
  deviceSnapshot,
  profileStats,
  timeCapture,
  profileRounds,
} from './deviceProfile'

describe('offline device diagnostics', () => {
  it('EC-device-cpu detects process changes and uses CPU time per logical core', () => {
    const stat = (start: number, utime: number) =>
      cpuSample(
        '9 (test app) S 0 0 0 0 0 0 0 0 0 0 ' +
          String(utime) +
          ' 50 0 0 0 0 0 0 ' +
          String(start),
      )
    const first = stat(7, 100)
    expect(processLoad(first, stat(7, 175), 100, 1500)).toBe(50)
    expect(processLoad(first, stat(8, 175), 100, 1500)).toBeNull()
    expect(processLoad(first, cpuSample('denied'), 100, 1500)).toBeNull()
    expect(processLoad(first, first, 0, 1500)).toBeNull()
  })
  it('EC-device-power separates unsupported and simulated readings from physical measurements', () => {
    const battery =
      '  temperature: 328\n  Charge counter: 4000111\n  level: 41\n  scale: 100\n  USB powered: true'
    const thermal = 'Thermal Status: 2'
    expect(deviceSnapshot(battery, thermal, false)).toMatchObject({
      batteryC: 32.8,
      chargeUAh: 4000111,
      batteryPercent: 41,
      powered: true,
      thermalStatus: 2,
    })
    expect(deviceSnapshot(battery, thermal, true)).toMatchObject({
      batteryC: null,
      chargeUAh: null,
      thermalStatus: null,
    })
    expect(deviceSnapshot('denied', '', false)).toMatchObject({
      batteryPercent: null,
      thermalStatus: null,
      powered: null,
    })
  })
  it('EC-device-time counts missed UI updates and rejects invalid run lengths', () => {
    expect(profileStats([100, null, 300, 200])).toEqual({
      observed: 3,
      missed: 1,
      median: 200,
      p90: 300,
      max: 300,
    })
    expect(profileStats([null]).median).toBeNull()
    expect(profileRounds('4')).toBe(4)
    for (const value of ['0', '4.1', 'Infinity', '5000'])
      expect(() => profileRounds(value)).toThrow()
  })
})

it('EC-profile-report parses a native report and rejects a hidden or silent run', () => {
  const observed = { observed: 6, missed: 0 }
  const result = {
    invalid: false,
    domMs: observed,
    twoFramesMs: observed,
    frameMs: observed,
    handlerMs: observed,
  }
  const message = 'log prefix ANYSTRING_PROFILE ' + JSON.stringify(result) + '\n'
  expect(parseReport(message)).toEqual(result)
  expect(parseReport('unrelated log')).toBeNull()
  expect(validReport(result)).toBe(true)
  expect(validReport({ ...result, invalid: true })).toBe(false)
  expect(validReport({ ...result, handlerMs: { observed: 0 } })).toBe(false)
  expect(validReport({ ...result, domMs: { observed: 0 } })).toBe(false)
})

it('EC-profile-fresh ignores old and truncated native log entries', () => {
  const log = 'ANYSTRING_PROFILE {"run":"old"}\nANYSTRING_PROFILE {"run":"new","a":{}\n'
  expect(parseReport(log, 'new')).toBeNull()
  expect(parseReport(log + 'ANYSTRING_PROFILE {"run":"new"}', 'new')).toEqual({
    run: 'new',
  })
})

it('EC-profile-discharge estimates whole-device energy only for supported unplugged intervals', () => {
  const start = deviceSnapshot(
    'USB powered: false\nCharge counter: 3000000\nvoltage: 4000',
    '',
    false,
  )
  const end = { ...start, chargeUAh: 2990000 }
  expect(dischargeMWh(start, end)).toBe(40)
  expect(dischargeMWh({ ...start, powered: true }, end)).toBeNull()
  expect(dischargeMWh(start, { ...end, chargeUAh: null })).toBeNull()
  expect(dischargeMWh(start, start)).toBeNull()
  expect(dischargeMWh(end, start)).toBeNull()
})

it('EC-profile-focus rejects Android measurements behind an OS dialog', () => {
  expect(
    profileInFocus(
      '  mCurrentFocus=Window{abc u0 com.badkirill.anystring.profile/com.badkirill.anystring.MainActivity}',
    ),
  ).toBe(true)
  expect(
    profileInFocus(
      '  mCurrentFocus=Window{abc u0 Application Not Responding: com.android.systemui}',
    ),
  ).toBe(false)
  expect(
    profileInFocus(
      '  mCurrentFocus=Window{abc u0 com.badkirill.anystring/com.badkirill.anystring.MainActivity}',
    ),
  ).toBe(false)
  expect(profileInFocus('')).toBeNull()
})

it('EC-profile-webview distinguishes updates, unavailable dumps and the current provider', () => {
  const dump = (version: string, pkg = 'com.google.android.webview') =>
    '  Current WebView package (name, version): (' +
    pkg +
    ', ' +
    version +
    ')\n' +
    '  Preferred WebView package (name, version): (com.android.webview, 134.0.1234.9)'
  const current = dump('159.0.8154.107')
  expect(webViewRuntime(current, current)).toEqual({
    before: 'com.google.android.webview@159.0.8154.107',
    after: 'com.google.android.webview@159.0.8154.107',
    changed: false,
  })
  expect(webViewRuntime(dump('134.0.6998.135'), current).changed).toBe(true)
  expect(
    webViewRuntime(current, dump('159.0.8154.107', 'com.android.webview')).changed,
  ).toBe(true)
  expect(webViewRuntime('denied', current)).toMatchObject({ before: null, changed: null })
  expect(webViewRuntime(current, '')).toMatchObject({ after: null, changed: null })
})

it('EC-gap-timing separates delayed frame timestamps and overlapping long tasks without double-counting', () => {
  const intervals = [
    { start: 10, end: 69, stampDelta: null },
    { start: 200, end: 260, stampDelta: 50 },
    { start: 270, end: 347, stampDelta: 66.6 },
    { start: 360, end: 451, stampDelta: 83.3 },
  ]
  const tasks = [
    { startTime: 69, duration: 70 },
    { startTime: 140, duration: 60 },
    { startTime: 222, duration: 66 },
    { startTime: 290, duration: 54 },
    { startTime: 451, duration: 51 },
  ]
  expect(summarizeGaps(intervals, tasks)).toEqual({
    lateTimestamps: 2,
    unknownTimestamps: 1,
    withLongTask: 2,
    withBoth: 1,
  })
  expect(summarizeGaps(intervals, null)).toEqual({
    lateTimestamps: 2,
    unknownTimestamps: 1,
    withLongTask: null,
    withBoth: null,
  })
  expect(summarizeGaps([], []).withLongTask).toBe(0)
})

it('EC-device-windows forwards state changes without counting them as audio', () => {
  const callbacks: number[] = []
  const received: unknown[] = []
  const pcm = new Float32Array(8192)
  const messages = ['idle', pcm, 'active', 'stopped']
  for (const data of messages) {
    timeCapture(
      new MessageEvent('message', { data }),
      (event) => {
        received.push(event.data)
      },
      callbacks,
    )
  }
  expect(received).toEqual(messages)
  expect(callbacks).toHaveLength(1)
  expect(callbacks[0]).toBeGreaterThanOrEqual(0)
})
