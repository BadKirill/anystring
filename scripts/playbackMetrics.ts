import { validReport } from './deviceProfile.ts'

interface Renderer {
  id: number
  cpuTime: number
}

// The page and its dedicated workers share the renderer's process counters.
// A replacement or missing counter would turn lost CPU time into a false win.
export function rendererShare(
  before: Renderer[],
  after: Renderer[],
  elapsedMs: number,
): number {
  if (!before.length || before.length !== after.length || !(elapsedMs > 0))
    throw new Error('Missing renderer CPU sample')
  let seconds = 0
  for (const start of before) {
    const finish = after.find((item) => item.id === start.id)
    if (!finish || finish.cpuTime < start.cpuTime)
      throw new Error('Renderer changed during profile')
    seconds += finish.cpuTime - start.cpuTime
  }
  if (!(seconds > 0)) throw new Error('No renderer CPU time')
  return (100000 * seconds) / elapsedMs
}

function field(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object')
    throw new Error('Missing section for ' + key)
  return Reflect.get(value, key)
}

function metric(value: unknown, key: string): number {
  const result = field(value, key)
  if (typeof result !== 'number' || !Number.isFinite(result) || result < 0)
    throw new Error('Invalid profile metric ' + key)
  return result
}

function misses(stats: unknown, rounds: number) {
  const count = metric(stats, 'missed')
  if (!Number.isInteger(count) || count + metric(stats, 'observed') !== rounds)
    throw new Error('Different number of plucks')
  return count
}

export function performanceRun(raw: unknown, name: string, rounds: number, cpu: number) {
  if (!validReport(raw) || field(raw, 'run') !== name)
    throw new Error('Invalid or stale profile')
  const rate = metric(raw, 'rate')
  const elapsed = metric(raw, 'elapsedMs')
  const dom = field(raw, 'domMs')
  const painted = field(raw, 'twoFramesMs')
  if (!rate || !elapsed) throw new Error('Empty playback')
  // Do not reward skipping audio work. Allow scheduling noise around the first and last hop.
  const expectedWindows = (elapsed * rate) / (1000 * 4096)
  if (metric(field(raw, 'handlerMs'), 'observed') < 0.8 * expectedWindows)
    throw new Error('Too few worklet windows')
  if (
    name === 'head' &&
    metric(field(raw, 'workerRoundTripMs'), 'observed') < 0.8 * expectedWindows
  )
    throw new Error('Too few worker responses')
  return {
    rate,
    rounds,
    missed: misses(dom, rounds),
    missedPaints: misses(painted, rounds),
    hint: metric(dom, 'p90'),
    paint: metric(painted, 'p90'),
    frame: metric(field(raw, 'frameMs'), 'p90'),
    gapsPerMinute: (60000 * metric(raw, 'over50ms')) / elapsed,
    cpu,
  }
}

type Run = ReturnType<typeof performanceRun>
type Pair = readonly [Run, Run]

// A timing regression must exceed both the relative and absolute allowance
// in both orders. Lost observations have no allowance.
const limits = [
  ['missed', 'Missed hints', 1, 0],
  ['missedPaints', 'Missed paints', 1, 0],
  ['hint', 'Hint P90 (ms)', 1.35, 100],
  ['paint', 'Paint P90 (ms)', 1.35, 100],
  ['frame', 'Frame P90 (ms)', 1.3, 6],
  ['gapsPerMinute', 'Gaps >50 ms/min', 2, 20],
  ['cpu', 'Renderer CPU (%)', 1.5, 8],
] as const

export function compareRuns(base: Pair, head: Pair) {
  if (
    [...base, ...head].some(
      (row) => row.rate !== base[0].rate || row.rounds !== base[0].rounds,
    )
  )
    throw new Error('Mismatched sample rates or plucks')
  const failures: string[] = []
  const lines = [
    '## Chromium playback · base → PR',
    'Two pairs in opposite order, ' +
      String(base[0].rounds) +
      ' plucks per run at ' +
      String(base[0].rate) +
      ' Hz.',
    '',
    '| Metric | Base 1 | PR 1 | PR 2 | Base 2 | Check |',
    '| --- | ---: | ---: | ---: | ---: | --- |',
  ]
  for (const [key, label, factor, delta] of limits) {
    const slower = (i: number) =>
      head[i][key] > Math.max(base[i][key] * factor, base[i][key] + delta)
    const failed =
      delta === 0
        ? head[0][key] + head[1][key] > base[0][key] + base[1][key]
        : slower(0) && slower(1)
    if (failed) failures.push(label)
    const values = [base[0], head[0], head[1], base[1]].map(
      (r) => Math.round(r[key] * 100) / 100,
    )
    lines.push('| ' + [label, ...values, failed ? 'fail' : 'pass'].join(' | ') + ' |')
  }
  lines.push(
    '',
    'Paint uses two animation frames. CPU includes renderer worker threads. See docs/CI.md for limits.',
    '',
  )
  return { failures, markdown: lines.join('\n') }
}
