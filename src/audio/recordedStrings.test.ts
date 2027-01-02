import { describe, expect, it } from 'vitest'

import { loadFixture, measure, SAMPLE_RATE, transpose } from '../test/recording'
import { centsBetween, midiToFrequency, midiToPitch } from '../core/music'
import { signalRms } from './pitchDetector'
import { condition, noise, type Condition } from '../test/recordingConditions'

// Independent spectral references for each take, not the ideal frequency of the string.
const clips = [
  ['bass-a2_f_rr1', 33, 54.84],
  ['bass-db2_f_rr1', 25, 34.57],
  ['bass-e2_ff_rr1', 28, 42.07],
  ['bass-e2_p_rr1', 28, 41.63],
  ['bass-eb3_f_rr1', 39, 77.78],
  ['bass-gb3_f_rr1', 42, 92.07],
  ['guitar-a2_vl3_rr1_1', 45, 109.75],
  ['guitar-e2_vl1_rr1_1', 40, 82.03],
  ['guitar-e2_vl4_rr1_1', 40, 82.45],
  ['guitar-eb3_vl3_rr1_1', 51, 155.47],
  ['guitar-eb4_vl3_rr1_1', 63, 310.95],
  ['guitar-gb3_vl3_rr1_1', 54, 185.32],
] as const

interface Benchmark extends Condition {
  minCorrect: number
  minTracked: number
  maxOctaves: number
}

// Regression floors use all 180 windows, including attack, missed notes and decay.
// Preserve the observed limits in the stress cases until the detector improves.
const cases: Benchmark[] = [
  { db: -24, minCorrect: 149, minTracked: 12, maxOctaves: 0 },
  { db: -42, minCorrect: 54, minTracked: 12, maxOctaves: 0 },
  { db: -50, minCorrect: 0, minTracked: 0, maxOctaves: 0 },
  { db: -24, snr: 20, minCorrect: 131, minTracked: 12, maxOctaves: 0 },
  { db: -24, snr: 12, minCorrect: 52, minTracked: 12, maxOctaves: 0 },
  { db: -24, emphasizeEven: true, minCorrect: 93, minTracked: 9, maxOctaves: 25 },
]

describe('recorded guitar and electric bass', () => {
  it('EC-recorded-level sets the requested RMS and reproducible noise power', () => {
    const raw = loadFixture('guitar-e2_vl1_rr1_1.wav', 'recorded-strings')
    const clean = condition(raw, 82.03, { db: -42 })
    const mixed = condition(raw, 82.03, { db: -42, snr: 12 })
    const residual = mixed.map((x, i) => x - (clean[i] ?? 0))
    expect(20 * Math.log10(signalRms(clean))).toBeCloseTo(-42, 2)
    expect(20 * Math.log10(signalRms(residual))).toBeCloseTo(-54, 2)
    const conditioned = condition(raw, 82.03, { db: -42, snr: 12 })
    expect(mixed.every((x, i) => x === conditioned[i])).toBe(true)
  })

  it('EC-recorded-noise rejects standalone noise, rumble and DC offset', () => {
    for (const level of [-24, -42, -50]) {
      const pcm = noise(SAMPLE_RATE, level).map(
        (x, i) => x + 0.01 + 0.005 * Math.sin((2 * Math.PI * 40 * i) / SAMPLE_RATE),
      )
      const m = measure(pcm, midiToPitch(28), 41.2, 0)
      expect(m.correctWindows + m.wrongNoteWindows).toBe(0)
    }
  })

  it.each([-45, 45])(
    'EC-recorded-detune rejects a false green at a %i cent shift',
    (shift) => {
      for (const [name, midi, hz] of clips) {
        const raw = loadFixture(name + '.wav', 'recorded-strings')
        const delta = shift - centsBetween(hz, midiToFrequency(midi))
        const detuned = transpose(raw, delta)
        const m = measure(
          detuned,
          midiToPitch(midi),
          hz * 2 ** (delta / 1200),
          0,
          name.startsWith('bass') ? 'bass' : 'guitar',
        )
        expect(m.correctWindows, name).toBeGreaterThan(0)
        expect(m.greenWindows, name).toBe(0)
      }
    },
  )

  it.each(cases)(
    'EC-recorded-strings tracks notes through the live window handler %j',
    (scenario) => {
      const results = clips.map(([name, midi, hz]) => {
        const raw = loadFixture(name + '.wav', 'recorded-strings')
        const pcm = condition(raw, hz, scenario)
        expect(
          pcm.every((x) => Math.abs(x) <= 1),
          name,
        ).toBe(true)
        const metrics = measure(
          pcm,
          midiToPitch(midi),
          hz,
          0,
          name.startsWith('bass') ? 'bass' : 'guitar',
        )
        const { absoluteCents, ...counts } = metrics
        const sorted = absoluteCents.sort((a, b) => a - b)
        const medianCents = sorted[Math.floor(sorted.length / 2)]
        return { name, ...counts, p50AbsCents: medianCents?.toFixed(2) ?? null }
      })
      const correct = results.reduce((sum, r) => sum + r.correctWindows, 0)
      const tracked = results.filter((r) => r.firstCorrectMs !== null).length
      const octaves = results.reduce((sum, r) => sum + r.octaveErrors, 0)
      console.info(
        '[recorded strings]',
        JSON.stringify({ scenario, correct, tracked, octaves, results }),
      )
      expect(
        results.every(
          (r) => r.correctWindows + r.wrongNoteWindows + r.noReadingWindows === 15,
        ),
      ).toBe(true)
      expect(results.reduce((total, r) => total + r.wrongNoteWindows, 0)).toBe(octaves)
      expect(octaves).toBeLessThanOrEqual(scenario.maxOctaves)
      expect(correct).toBeGreaterThanOrEqual(scenario.minCorrect)
      expect(tracked).toBeGreaterThanOrEqual(scenario.minTracked)
      for (const r of results) {
        if (r.firstCorrectMs !== null) expect(r.firstCorrectMs, r.name).toBeLessThan(850)
      }
    },
  )
})
