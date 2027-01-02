// Same Chromium, production builds, fixture takes and interaction count on both sides.
// Collect this snapshot after Stop, a background round trip, and forced garbage collection.
export interface Checkpoint {
  cycle: number
  heapBytes: number
  backingBytes: number
  nodes: number
  listeners: number
  liveTracks: number
  workers: number
  openCapture: number
  openPlayback: number
  AudioContext: number
  AudioWorkletNode: number
  MediaStreamTrack: number
  MessagePort: number
  AudioBuffer: number
  Worker: number
}

export interface BassTake {
  file: string
  firstCorrectMs: number
  correctWindows: number
}

// Last interaction in the scripted cycle when a callback ran. No DOM text
// or note labels may be recorded. A gap can span multiple interactions.
export interface LifetimeGap {
  cycle: number
  action:
    'ready' | 'Start tuning' | 'Chromatic' | 'Strings' | 'preview' | 'resume' | 'Stop'
  stampMs: number
  callbackMs: number
}

export interface LifetimeRun {
  gaps: LifetimeGap[]
  checkpoints: Checkpoint[]
  frames: number[]
  audio: BassTake[]
}

export const CYCLES = 100
export const INTERVAL = 20

export function frameStats(frames: number[]) {
  if (frames.length < 100 || frames.some((ms) => !Number.isFinite(ms) || ms <= 0))
    throw new Error('Insufficient valid animation frames')
  const sorted = [...frames].sort((a, b) => a - b)
  const rank = (p: number) => sorted[Math.ceil(p * frames.length) - 1]
  return {
    count: frames.length,
    p95: rank(0.95),
    p99: rank(0.99),
    over50: frames.filter((ms) => ms > 50).length,
  }
}

function validate({ checkpoints, audio }: LifetimeRun) {
  if (
    checkpoints.length !== CYCLES / INTERVAL + 1 ||
    checkpoints.some(
      (row, i) =>
        row.cycle !== i * INTERVAL ||
        Object.values(row).some((n) => !Number.isSafeInteger(n) || n < 0),
    )
  )
    throw new Error('Incomplete lifetime checkpoints')
  if (
    audio.length !== 4 ||
    new Set(audio.map((t) => t.file)).size !== 4 ||
    audio.some(
      (t) =>
        !Number.isFinite(t.firstCorrectMs) || !Number.isSafeInteger(t.correctWindows),
    )
  )
    throw new Error('Incomplete audio evidence')
}

const budgets = {
  heapBytes: 1024 * 1024,
  backingBytes: 512 * 1024,
  nodes: 100,
  listeners: 20,
  AudioContext: 2,
  AudioWorkletNode: 2,
  MessagePort: 6,
  MediaStreamTrack: 12,
  Worker: 2,
  AudioBuffer: 4,
}

function growth(rows: Checkpoint[], key: keyof typeof budgets) {
  return rows[rows.length - 1][key] - rows[0][key]
}

function sustained(rows: Checkpoint[], key: keyof typeof budgets) {
  // Chromium may retain ended wrappers for one inspection batch. Compare
  // full batches, capped at two mic opens per cycle. Live tracks never qualify.
  if (key === 'MediaStreamTrack')
    return (
      rows[rows.length - 1][key] - Math.min(rows[1][key], rows[0][key] + 2 * INTERVAL)
    )
  return growth(rows, key)
}

function tracksReturned(base: Checkpoint[], head: Checkpoint[]) {
  // After explicit detach, a wrapper returning in even one complete batch
  // is a regression. Legacy baselines still use the bounded growth check.
  const detached = base.slice(1).every((row) => row.MediaStreamTrack === 0)
  return detached && head.slice(1).some((row) => row.MediaStreamTrack > 0)
}

function compareResources(base: Checkpoint[], head: Checkpoint[]) {
  const failures: string[] = []
  const warnings: string[] = []
  for (const key of ['liveTracks', 'workers', 'openCapture'] as const) {
    if (head.some((row) => row[key] > 0)) failures.push(key)
  }
  if (head.some((row, i) => row.openPlayback > Math.min(1, base[i].openPlayback)))
    failures.push('openPlayback')
  if (head.some((row) => row.openPlayback > 0)) warnings.push('openPlayback')
  for (const key of Object.keys(budgets) as (keyof typeof budgets)[]) {
    const delta = growth(head, key)
    if (
      (key === 'MediaStreamTrack' && tracksReturned(base, head)) ||
      sustained(head, key) > budgets[key] + Math.max(0, sustained(base, key))
    )
      failures.push(key)
    else if (delta > budgets[key]) warnings.push(key)
  }
  return { failures, warnings }
}

export function compareLifetime(base: LifetimeRun, head: LifetimeRun) {
  validate(base)
  validate(head)
  const { failures, warnings } = compareResources(base.checkpoints, head.checkpoints)
  const before = frameStats(base.frames)
  const after = frameStats(head.frames)
  for (const key of ['p95', 'p99'] as const) {
    // Do not flag one extra display interval on a busy shared runner.
    if (after[key] > before[key] + Math.max(17, before[key] * 0.25)) failures.push(key)
  }
  for (const take of base.audio) {
    const result = head.audio.find((t) => t.file === take.file)
    if (!result) throw new Error('Mismatched audio evidence')
    if (
      result.correctWindows < take.correctWindows ||
      result.firstCorrectMs > take.firstCorrectMs
    )
      failures.push(take.file)
  }
  return { failures, warnings, before, after }
}

export function lifetimeSummary(
  base: LifetimeRun,
  head: LifetimeRun,
  result: ReturnType<typeof compareLifetime>,
) {
  const lines = [
    '## Tuner lifetime · 100 cycles per build',
    '',
    '| Metric | Base | Head |',
    '| --- | ---: | ---: |',
  ]
  const row = (name: string, a: number, b: number) =>
    lines.push(
      ['', name, String(Math.round(a * 10) / 10), String(Math.round(b * 10) / 10), '']
        .join(' | ')
        .trim(),
    )
  for (const key of ['count', 'p95', 'p99', 'over50'] as const)
    row('rAF ' + key, result.before[key], result.after[key])
  const slowCallbacks = (run: LifetimeRun) =>
    run.gaps.filter((gap) => gap.callbackMs > 50).length
  row('Callback gaps over 50 ms', slowCallbacks(base), slowCallbacks(head))
  const correct = (run: LifetimeRun) =>
    run.audio.reduce((sum, t) => sum + t.correctWindows, 0)
  row('Correct windows · four bass takes', correct(base), correct(head))
  for (const key of ['liveTracks', 'workers', 'openCapture', 'openPlayback'] as const) {
    const peak = (run: LifetimeRun) => Math.max(...run.checkpoints.map((c) => c[key]))
    row('Peak after Stop · ' + key, peak(base), peak(head))
  }
  for (const key of Object.keys(budgets) as (keyof typeof budgets)[]) {
    row(
      'Post-GC change · ' + key,
      growth(base.checkpoints, key),
      growth(head.checkpoints, key),
    )
  }
  lines.push(
    '',
    'rAF percentiles are milliseconds in headless Chromium. over50 counts intervals longer than 50 ms.',
  )
  if (result.warnings.length)
    lines.push('', '**Retention to inspect** — ' + result.warnings.join(', '))
  if (result.failures.length) lines.push('', '**Failed** — ' + result.failures.join(', '))
  return lines.join('\n') + '\n'
}
