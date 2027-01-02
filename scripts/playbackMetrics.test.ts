import { describe, expect, it } from 'vitest'
import { compareRuns, performanceRun, rendererShare } from './playbackMetrics'

const stats = { observed: 10, missed: 0, p90: 400 }
const report = {
  run: 'base',
  invalid: false,
  elapsedMs: 16000,
  rate: 48000,
  domMs: stats,
  twoFramesMs: { ...stats, p90: 430 },
  frameMs: { observed: 960, missed: 0, p90: 17 },
  handlerMs: { observed: 186, missed: 0, p90: 8 },
  over50ms: 2,
}

describe('performance on matching plucks', () => {
  it('EC-performance-cpu counts renderer threads even if the main callback shrinks', () => {
    const before = [
      { id: 3, cpuTime: 1 },
      { id: 4, cpuTime: 0.25 },
    ]
    const after = [
      { id: 4, cpuTime: 0.75 },
      { id: 3, cpuTime: 2 },
    ]
    expect(rendererShare(before, after, 10000)).toBeCloseTo(15)
    expect(() => rendererShare(before, after.slice(1), 10000)).toThrow()
    expect(() => rendererShare([], [], 10000)).toThrow()
    expect(() => rendererShare(after, before, 10000)).toThrow()
    const a = performanceRun(report, 'base', 10, 15)
    const b = performanceRun(
      { ...report, handlerMs: { ...report.handlerMs, p90: 0 } },
      'base',
      10,
      30,
    )
    expect(compareRuns([a, a], [b, b]).failures).toEqual(['Renderer CPU (%)'])
  })

  it('EC-performance-match rejects stale, truncated, hidden and incompatible measurements', () => {
    for (const patch of [
      { invalid: true },
      { run: 'head' },
      { elapsedMs: 0 },
      { domMs: { ...stats, observed: 9 } },
      { twoFramesMs: { ...stats, missed: 1 } },
      { frameMs: { observed: 400, p90: null } },
      { handlerMs: { observed: 0 } },
      { handlerMs: { observed: 12 } },
      { over50ms: -1 },
    ])
      expect(() => performanceRun({ ...report, ...patch }, 'base', 10, 12)).toThrow()
    const a = performanceRun(report, 'base', 10, 12)
    expect(() => compareRuns([a, a], [a, { ...a, rate: 44100 }])).toThrow()
  })

  it('EC-performance-loss detects missing hints even if surviving hints appear sooner', () => {
    const a = performanceRun(report, 'base', 10, 12)
    const fewer = { ...stats, observed: 9, missed: 1, p90: 280 }
    const b = performanceRun(
      { ...report, domMs: fewer, twoFramesMs: fewer },
      'base',
      10,
      12,
    )
    const comparison = compareRuns([a, a], [b, a])
    expect(comparison.failures).toEqual(['Missed hints', 'Missed paints'])
    expect(comparison.markdown).toContain('Missed hints')
  })

  it('EC-performance-noise tolerates one noisy run but rejects repeated slowdowns', () => {
    const a = performanceRun(report, 'base', 10, 12)
    const b = performanceRun(
      {
        ...report,
        over50ms: 10,
        frameMs: { ...report.frameMs, p90: 28 },
        domMs: { ...stats, p90: 650 },
        twoFramesMs: { ...stats, p90: 740 },
      },
      'base',
      10,
      12,
    )
    expect(compareRuns([a, a], [a, b]).failures).toEqual([])
    const noisy = { ...a, frame: 22, gapsPerMinute: 15, cpu: 18 }
    expect(compareRuns([a, a], [noisy, noisy]).failures).toEqual([])
    expect(compareRuns([a, a], [b, b]).failures).toEqual([
      'Hint P90 (ms)',
      'Paint P90 (ms)',
      'Frame P90 (ms)',
      'Gaps >50 ms/min',
    ])
    const equal = performanceRun(
      { ...report, over50ms: 4, elapsedMs: 32000, handlerMs: { observed: 374 } },
      'base',
      10,
      12,
    )
    expect(equal.gapsPerMinute).toBe(a.gapsPerMinute)
  })
})

it('EC-performance-worker requires enough real worker replies on the candidate', () => {
  const input = { ...report, run: 'head' }
  for (const observed of [0, 10, 130]) {
    expect(() =>
      performanceRun({ ...input, workerRoundTripMs: { observed } }, 'head', 10, 15),
    ).toThrow(/worker/i)
  }
  expect(() =>
    performanceRun({ ...input, workerRoundTripMs: { observed: 185 } }, 'head', 10, 15),
  ).not.toThrow()
  expect(() => performanceRun(report, 'base', 10, 15)).not.toThrow()
})
