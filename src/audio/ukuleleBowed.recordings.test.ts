import { describe, expect, it } from 'vitest'

import { midiToPitch } from '../core/music'
import type { Tuning } from '../core/tunings'
import { loadFixture, measure } from '../test/recording'
import { condition, type Condition } from '../test/recordingConditions'

type Instrument = Exclude<Tuning['instrument'], 'guitar' | 'bass'>
type Take = readonly [source: string, midi: number, measuredHz: number]
type Limits = readonly [minCorrect: number, minTracked: number, maxOctaves: number]

const profiles = {
  original: null,
  quiet: { db: -50 },
  noisy: { db: -24, snr: 12 },
  overtones: { db: -24, emphasizeEven: true },
  combined: { db: -50, snr: 12, emphasizeEven: true },
} satisfies Record<string, Condition | null>

interface Suite {
  instrument: Instrument
  takes: Take[]
  limits: Record<keyof typeof profiles, Limits>
}

// MIDI is sounding pitch. Source labels use several different octave conventions.
const suites: Suite[] = [
  {
    instrument: 'ukulele',
    takes: [
      ['G4', 67, 392.76],
      ['C4', 60, 261.72],
      ['E4', 64, 328.52],
      ['A4', 69, 439.74],
    ],
    limits: {
      original: [50, 4, 0],
      quiet: [40, 4, 0],
      noisy: [25, 4, 0],
      overtones: [44, 4, 1],
      combined: [23, 4, 0],
    },
  },
  {
    instrument: 'violin',
    takes: [
      ['LLVln_ArcoVib_G3_p', 55, 195.65],
      ['LLVln_ArcoVib_A4_f', 69, 443.47],
      ['LLVln_ArcoVib_E5_p', 76, 664.39],
      ['LLVln_ArcoVib_C6_f', 84, 1034.62],
      ['LLVln_Pizz_A4_f_RR1', 69, 439.18],
      ['LLVln_Pizz_G3_f_RR1', 55, 194.34],
    ],
    limits: {
      original: [70, 6, 0],
      quiet: [63, 6, 0],
      noisy: [48, 5, 0],
      overtones: [72, 6, 0],
      combined: [49, 5, 0],
    },
  },
  {
    instrument: 'viola',
    takes: [
      ['805549', 53, 175.25],
      ['805550', 65, 342.32],
      ['805553', 55, 194.56],
      ['805554', 67, 381.26],
    ],
    limits: {
      original: [45, 4, 0],
      quiet: [45, 4, 0],
      noisy: [42, 4, 0],
      overtones: [44, 4, 0],
      combined: [38, 4, 0],
    },
  },
  {
    instrument: 'cello',
    takes: [
      ['C1_p_g', 36, 65.52],
      ['C1_f_d', 36, 65.66],
      ['A1_mf_g', 45, 109.84],
      ['A2_p_d', 57, 220.2],
      ['C1_1', 36, 65.18],
      ['A2_1', 57, 219.86],
    ],
    limits: {
      original: [63, 6, 4],
      quiet: [63, 6, 0],
      noisy: [60, 6, 0],
      overtones: [57, 6, 7],
      combined: [54, 6, 7],
    },
  },
  {
    instrument: 'double-bass',
    takes: [
      ['BKCtbss_SusNV_E0_v1_rr1', 28, 41.23],
      ['BKCtbss_SusNV_E0_v3_rr1', 28, 41.2],
      ['BKCtbss_SusNV_G0_v1_rr1', 31, 48.99],
      ['BKCtbss_SusNV_D1_v3_rr1', 38, 73.38],
      ['BKCtbss_Pizz_E0_v3_rr1', 28, 40.9],
      ['BKCtbss_Pizz_D1_v1_rr1', 38, 73.72],
    ],
    limits: {
      original: [61, 5, 2],
      quiet: [48, 4, 2],
      noisy: [59, 5, 3],
      overtones: [43, 5, 11],
      combined: [44, 5, 3],
    },
  },
]

function readTake(instrument: Instrument, source: string): Float32Array {
  return loadFixture(instrument + '-' + source + '.wav', 'recorded-strings')
}

function score(
  instrument: Instrument,
  [source, midi, hz]: Take,
  profile: Condition | null,
) {
  const raw = readTake(instrument, source)
  const samples = profile ? condition(raw, hz, profile) : raw
  expect(
    samples.every((x) => Math.abs(x) <= 1),
    source,
  ).toBe(true)
  const reading = measure(samples, midiToPitch(midi), hz, 0, instrument)
  const { absoluteCents, ...counts } = reading
  expect(counts.correctWindows + counts.noReadingWindows + counts.wrongNoteWindows).toBe(
    15,
  )
  expect(counts.wrongNoteWindows, source).toBe(counts.octaveErrors)
  const sorted = absoluteCents.sort((a, b) => a - b)
  return { source, ...counts, p50AbsCents: sorted[Math.floor(sorted.length / 2)] ?? null }
}

describe.each(suites)('recorded $instrument', ({ instrument, takes, limits }) => {
  for (const [name, profile] of Object.entries(profiles)) {
    it('EC-ukulele-bowed tracks ' + name + ' windows', () => {
      const results = takes.map((take) => score(instrument, take, profile))
      const correct = results.reduce((sum, r) => sum + r.correctWindows, 0)
      const tracked = results.filter((r) => r.firstCorrectMs !== null).length
      const octaves = results.reduce((sum, r) => sum + r.octaveErrors, 0)
      console.info(
        '[instrument]',
        JSON.stringify({ instrument, name, correct, tracked, octaves, results }),
      )
      const [minCorrect, minTracked, maxOctaves] = limits[name as keyof typeof profiles]
      expect(octaves).toBeLessThanOrEqual(maxOctaves)
      expect(tracked).toBeGreaterThanOrEqual(minTracked)
      expect(correct).toBeGreaterThanOrEqual(minCorrect)
    })
  }
})

it.each(['body-tap', 'chuck'])('EC-ukulele-percussion rejects ukulele %s', (file) => {
  const pcm = readTake('ukulele', file)
  const result = measure(pcm, midiToPitch(60), 261.63, 0, 'ukulele')
  expect(result.noReadingWindows).toBe(15)
  expect(result.greenWindows).toBe(0)
})

it.each([
  ['805550', 65, 342.32],
  ['805554', 67, 381.26],
] as const)(
  'EC-viola-flat detects flat viola %s without a green target',
  (file, midi, hz) => {
    const result = measure(readTake('viola', file), midiToPitch(midi), hz, 0, 'viola')
    expect(result.correctWindows).toBeGreaterThanOrEqual(9)
    expect(result.greenWindows).toBe(0)
  },
)
