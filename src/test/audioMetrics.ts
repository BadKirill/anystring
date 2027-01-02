import type { measure } from './recording'

export interface Observation extends Pick<
  ReturnType<typeof measure>,
  | 'firstCorrectMs'
  | 'correctWindows'
  | 'wrongNoteWindows'
  | 'noReadingWindows'
  | 'octaveErrors'
  | 'greenWindows'
  | 'absoluteCents'
> {
  instrument: string
  name: string
  kind: 'note' | 'noise' | 'detuned'
  processingMs: number
}

function percentile(values: number[], fraction: number): number | null {
  const value = values.sort((a, b) => a - b)[Math.ceil(fraction * values.length) - 1]
  return value === undefined ? null : Math.round(value * 100) / 100
}

function windowCount(row: Observation): number {
  return row.noReadingWindows + row.correctWindows + row.wrongNoteWindows
}

export function summarize(rows: Observation[]) {
  const notes = rows.filter((r) => r.kind === 'note')
  const noise = rows.filter((r) => r.kind === 'noise')
  const detuned = rows.filter((r) => r.kind === 'detuned')
  const sum = (items: Observation[], value: (r: Observation) => number) =>
    items.reduce((n, r) => n + value(r), 0)
  const times = notes.flatMap((r) =>
    r.firstCorrectMs === null ? [] : [r.firstCorrectMs],
  )
  const errors = notes.flatMap((r) => r.absoluteCents)
  const duration = sum(rows, (r) => r.processingMs)
  return {
    takes: notes.length,
    tracked: times.length,
    windows: sum(notes, windowCount),
    correct: sum(notes, (r) => r.correctWindows),
    wrong: sum(notes, (r) => r.wrongNoteWindows),
    octaves: sum(notes, (r) => r.octaveErrors),
    medianCents: percentile(errors, 0.5),
    p90Cents: percentile(errors, 0.9),
    medianMs: percentile(times, 0.5),
    p90Ms: percentile(times, 0.9),
    detunedCorrect: sum(detuned, (r) => r.correctWindows),
    falseGreens: sum(detuned, (r) => r.greenWindows),
    detunedWindows: sum(detuned, windowCount),
    falsePositives: sum(noise, (r) => r.correctWindows + r.wrongNoteWindows),
    noiseWindows: sum(noise, windowCount),
    msPerWindow:
      Math.round((1000 * duration) / Math.max(1, sum(rows, windowCount))) / 1000,
  }
}

type Score = ReturnType<typeof summarize>

export function regressions(base: Score, head: Score): string[] {
  const failed: string[] = []
  for (const key of ['takes', 'windows', 'noiseWindows', 'detunedWindows'] as const) {
    if (head[key] !== base[key]) failed.push(key)
  }
  for (const key of ['tracked', 'correct', 'detunedCorrect'] as const)
    if (head[key] < base[key]) failed.push(key)
  for (const key of ['wrong', 'octaves', 'falseGreens', 'falsePositives'] as const)
    if (head[key] > base[key]) failed.push(key)
  return failed.concat(distributionLosses(base, head))
}

function distributionLosses(base: Score, head: Score): string[] {
  const failed: string[] = []
  for (const key of ['medianMs', 'p90Ms', 'medianCents', 'p90Cents'] as const) {
    const prior = base[key]
    const next = head[key]
    const tolerance = key.endsWith('Ms') ? 0 : 0.5
    if (prior !== null && (next === null || next > prior + tolerance)) failed.push(key)
  }
  return failed
}

function ratio(n: number, d: number): string {
  return d === 0 ? '—' : String(n) + '/' + String(d)
}

function columns(s: Score) {
  return [
    ratio(s.tracked, s.takes),
    ratio(s.correct, s.windows),
    s.medianCents,
    s.p90Cents,
    s.medianMs,
    s.p90Ms,
    s.wrong,
    s.octaves,
    ratio(s.falseGreens, s.detunedWindows),
    ratio(s.falsePositives, s.noiseWindows),
    s.msPerWindow,
  ]
}

export function formatSummary(
  instrument: string,
  base: Score,
  head: Score,
  failed = regressions(base, head),
): string {
  const prior = columns(base)
  const cells = columns(head).map(
    (value, i) => String(prior[i] ?? '—') + ' → ' + String(value ?? '—'),
  )
  return '| ' + [instrument, ...cells, failed.join(', ') || 'pass'].join(' | ') + ' |'
}

export function pairedLatency(base: Observation[], head: Observation[]) {
  const hits = (rows: Observation[]) =>
    rows.filter((r) => r.kind === 'note' && r.firstCorrectMs !== null)
  const after = new Map(hits(head).map((row) => [row.name, row]))
  const before = hits(base)
  const matched = before.filter((row) => after.has(row.name))
  const times = (rows: Observation[]) => {
    const { medianMs, p90Ms } = summarize(rows)
    return { medianMs, p90Ms }
  }
  return {
    matched: matched.length,
    lost: before.length - matched.length,
    base: times(matched),
    head: times(matched.flatMap((row) => after.get(row.name) ?? [])),
  }
}
