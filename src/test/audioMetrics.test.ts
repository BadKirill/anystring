import { expect, it } from 'vitest'
import {
  pairedLatency,
  summarize,
  regressions,
  formatSummary,
  type Observation,
} from './audioMetrics'

const ok: Observation = {
  instrument: 'bass',
  name: 'A',
  firstCorrectMs: 300,
  correctWindows: 3,
  wrongNoteWindows: 0,
  octaveErrors: 0,
  noReadingWindows: 2,
  absoluteCents: [1, 2, 3],
  greenWindows: 0,
  kind: 'note',
  processingMs: 4,
}

it('EC-audio-report counts misses, false greens and octave errors with explicit denominators', () => {
  const score = summarize([
    ok,
    {
      ...ok,
      firstCorrectMs: null,
      correctWindows: 0,
      noReadingWindows: 4,
      wrongNoteWindows: 1,
      octaveErrors: 1,
      absoluteCents: [1200],
    },
    { ...ok, kind: 'detuned', greenWindows: 2 },
  ])
  expect(score).toMatchObject({
    takes: 2,
    tracked: 1,
    windows: 10,
    correct: 3,
    wrong: 1,
    octaves: 1,
    medianCents: 2,
    p90Cents: 1200,
    medianMs: 300,
    p90Ms: 300,
    falseGreens: 2,
    detunedWindows: 5,
  })
  expect(summarize([]).medianMs).toBeNull()
  expect(summarize([]).p90Cents).toBeNull()
})

it('EC-audio-regression blocks quality losses and missing inputs while ignoring wall time', () => {
  const base = summarize([ok])
  expect(regressions(base, { ...base, msPerWindow: 999 })).toEqual([])
  for (const key of ['tracked', 'correct', 'takes', 'windows'] as const) {
    expect(regressions(base, { ...base, [key]: base[key] - 1 })).toContain(key)
  }
  for (const key of ['wrong', 'octaves', 'falseGreens', 'falsePositives'] as const) {
    expect(regressions(base, { ...base, [key]: 1 })).toContain(key)
  }
  expect(regressions(base, { ...base, p90Ms: 500, medianCents: 5 })).toEqual(
    expect.arrayContaining(['p90Ms', 'medianCents']),
  )
  expect(regressions(base, { ...base, p90Ms: null })).toContain('p90Ms')
  const summary = formatSummary('bass', base, { ...base, tracked: 0 })
  expect(summary).toContain('bass')
  expect(summary).toContain('tracked')
  expect(summary).toContain('0/1')
})

it('EC-negative-controls counts published notes on background even when far from target', () => {
  const negatives = summarize([
    { ...ok, kind: 'noise', correctWindows: 1, wrongNoteWindows: 2 },
  ])
  expect(negatives.falsePositives).toBe(3)
  expect(negatives.noiseWindows).toBe(5)
  expect(negatives.tracked).toBe(0)
})

it('EC-paired-time compares the same hits even when a slower take becomes detectable', () => {
  const miss = {
    ...ok,
    name: 'quiet',
    firstCorrectMs: null,
    correctWindows: 0,
    noReadingWindows: 5,
  }
  const late = { ...ok, name: 'quiet', firstCorrectMs: 900 }
  const pair = pairedLatency([ok, miss], [ok, late])
  expect(pair).toMatchObject({
    matched: 1,
    lost: 0,
    base: { p90Ms: 300 },
    head: { p90Ms: 300 },
  })
  expect(pairedLatency([ok, miss], [miss, late]).lost).toBe(1)
})
