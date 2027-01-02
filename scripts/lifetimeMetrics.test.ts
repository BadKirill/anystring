import { expect, it, vi } from 'vitest'
import { installFrames } from './lifetimeProbe'
import {
  compareLifetime,
  frameStats,
  lifetimeSummary,
  type LifetimeRun,
} from './lifetimeMetrics'

function run(): LifetimeRun {
  return {
    gaps: [],
    checkpoints: [0, 20, 40, 60, 80, 100].map((cycle) => ({
      cycle,
      heapBytes: 3200000 + cycle * 10,
      backingBytes: 300000,
      nodes: 162,
      listeners: 190,
      liveTracks: 0,
      workers: 0,
      openCapture: 0,
      openPlayback: 0,
      AudioContext: 0,
      AudioWorkletNode: 0,
      MediaStreamTrack: 10,
      MessagePort: 2,
      AudioBuffer: 0,
      Worker: 0,
    })),
    frames: Array.from({ length: 1000 }, () => 16.7),
    audio: ['neck', 'bridge', 'yamaha', 'swag'].map((file) => ({
      file,
      firstCorrectMs: 374,
      correctWindows: 9,
    })),
  }
}

it('EC-lifetime-active fails on live inputs or workers at any checkpoint', () => {
  for (const key of ['liveTracks', 'workers', 'openCapture'] as const) {
    const head = run()
    head.checkpoints[2][key]++
    expect(compareLifetime(run(), head).failures.join()).toContain(key)
  }
})

it('EC-lifetime-retained distinguishes stopped from released graphs', () => {
  const legacy = run()
  for (const row of legacy.checkpoints) {
    row.AudioContext = row.AudioWorkletNode = row.cycle * 2
    row.openPlayback = 1
  }
  const known = compareLifetime(legacy, legacy)
  expect(known.failures).toEqual([])
  expect(known.warnings.join()).toContain('AudioWorkletNode')
  expect(compareLifetime(legacy, run()).warnings).toEqual([])
  const regression = compareLifetime(run(), legacy)
  expect(regression.failures.join()).toContain('AudioWorkletNode')
  expect(regression.failures.join()).toContain('openPlayback')
  legacy.checkpoints[3].openPlayback = 2
  expect(compareLifetime(legacy, legacy).failures.join()).toContain('openPlayback')
})

it('EC-lifetime-growth compares post-GC growth after warm-up, not process size', () => {
  const head = run()
  for (const row of head.checkpoints) row.heapBytes += 3000000
  expect(compareLifetime(run(), head).failures).toEqual([])
  for (const row of head.checkpoints) {
    row.heapBytes += row.cycle * 50000
    row.listeners += row.cycle
  }
  expect(compareLifetime(run(), head).failures.join()).toContain('heapBytes')
  expect(compareLifetime(run(), head).failures.join()).toContain('listeners')
})

it('EC-lifetime-frames uses nearest-rank percentiles and keeps slow frames', () => {
  const frames = Array.from({ length: 100 }, (_, i) => 100 - i)
  expect(frameStats(frames)).toMatchObject({ p95: 95, p99: 99, over50: 50 })
  const head = run()
  head.frames.fill(90, 0, 20)
  const result = compareLifetime(run(), head)
  expect(result.failures.join()).toContain('p99')
  expect(result.failures.join()).not.toContain('p95')
})

it('EC-lifetime-evidence rejects truncated or non-finite measurements', () => {
  const head = run()
  head.checkpoints.pop()
  expect(() => compareLifetime(run(), head)).toThrow(/checkpoint/i)
  expect(() => frameStats([])).toThrow()
  expect(() => frameStats([16, Number.NaN])).toThrow()
})

it('EC-lifetime-quality compares like-for-like takes and rejects missing data', () => {
  const head = run()
  head.audio.reverse()
  expect(compareLifetime(run(), head).failures).toEqual([])
  head.audio[0].correctWindows--
  head.audio[1].correctWindows++
  head.audio[2].firstCorrectMs += 94
  const failed = compareLifetime(run(), head).failures.join()
  expect(failed).toContain('swag')
  expect(failed).toContain('bridge')
  head.audio.pop()
  expect(() => compareLifetime(run(), head)).toThrow(/audio/i)
})

it('EC-lifetime-summary reports resources even when the timing gate fails', () => {
  const head = run()
  head.frames.fill(96)
  head.checkpoints[5].AudioWorkletNode = 100
  const summary = lifetimeSummary(run(), head, compareLifetime(run(), head))
  expect(summary).toContain('p99')
  expect(summary).toContain('AudioWorkletNode')
  expect(summary).toContain('100')
  expect(summary).toContain('Failed')
  expect(summary).toContain('Correct windows')
})

it('EC-lifetime-ended tracks retained across many full batches fail, a stable ended pool remains visible', () => {
  const head = run()
  for (const row of head.checkpoints.slice(1)) row.MediaStreamTrack = 42
  const pool = compareLifetime(run(), head)
  expect(pool.failures).toEqual([])
  expect(pool.warnings).toContain('MediaStreamTrack')
  for (const row of head.checkpoints.slice(1)) row.MediaStreamTrack += row.cycle
  expect(compareLifetime(run(), head).failures).toContain('MediaStreamTrack')
})

it('EC-lifetime-detached rejects even transient returns of wrappers after complete release', () => {
  const base = run()
  for (const row of base.checkpoints.slice(1)) row.MediaStreamTrack = 0
  const head = structuredClone(base)
  expect(compareLifetime(base, head).failures).toEqual([])
  for (const row of head.checkpoints.slice(1)) {
    row.MediaStreamTrack = 1
    expect(compareLifetime(base, head).failures).toContain('MediaStreamTrack')
    row.MediaStreamTrack = 0
  }
  expect(compareLifetime(base, run()).failures).toContain('MediaStreamTrack')
  expect(compareLifetime(run(), base).failures).toEqual([])
})

it('EC-lifetime-gap records slow callbacks and late rAF timestamps independently', () => {
  const page = document.implementation.createHTMLDocument()
  vi.stubGlobal('document', page)
  const now = vi.spyOn(performance, 'now')
  const raf = vi.fn<typeof requestAnimationFrame>()
  vi.stubGlobal('requestAnimationFrame', raf)
  const frame = (stamp: number, wall: number) => {
    now.mockReturnValue(wall)
    raf.mock.lastCall?.[0](stamp)
  }
  const button = page.createElement('button')
  const label = page.createElement('span')
  button.append(label)
  page.body.append(button)
  installFrames()
  frame(1, 1)
  window.sampleLifetimeFrames(21)
  frame(100, 100)
  button.className = 'string-button'
  label.textContent = 'Private'
  label.click()
  frame(116, 178)
  frame(180, 181)
  page.dispatchEvent(new Event('visibilitychange'))
  frame(230, 231)
  frame(290, 295)
  button.className = ''
  label.textContent = 'Stop'
  button.click()
  label.textContent = 'Start tuning'
  button.click()
  frame(360, 365)
  const batch = window.sampleLifetimeFrames(null)
  expect(batch.frames).toEqual([16, 64, 50, 60, 70])
  expect(batch.gaps).toEqual([
    { cycle: 21, action: 'preview', stampMs: 16, callbackMs: 78 },
    { cycle: 21, action: 'preview', stampMs: 64, callbackMs: 3 },
    { cycle: 21, action: 'resume', stampMs: 60, callbackMs: 64 },
    { cycle: 22, action: 'Start tuning', stampMs: 70, callbackMs: 70 },
  ])
  const head = run()
  head.gaps = batch.gaps
  expect(lifetimeSummary(run(), head, compareLifetime(run(), head))).toContain(
    'Callback gaps over 50 ms | 0 | 3',
  )
  frame(800, 810)
  window.sampleLifetimeFrames(41)
  frame(1000, 1020)
  frame(1016, 1035)
  expect(window.sampleLifetimeFrames(null)).toEqual({ frames: [16], gaps: [] })
})
