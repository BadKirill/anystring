import { expect, it } from 'vitest'
import {
  compareLifetime,
  frameStats,
  lifetimeSummary,
  type LifetimeRun,
} from './lifetimeMetrics'

function run(): LifetimeRun {
  return {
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
