import { describe, expect, it } from 'vitest'

import { loadFixture, measure, SAMPLE_RATE, transpose } from '../test/recording'
import { centsBetween, midiToFrequency, midiToPitch } from '../core/music'
import { signalRms } from './pitchDetector'
import { condition, noise } from '../test/recordingConditions'

import { clips, cases } from '../test/recordingCorpus'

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
        return { name, ...counts, p50AbsCents: medianCents ?? null }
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
      expect(octaves).toBe(0)
      expect(correct).toBeGreaterThanOrEqual(scenario.minCorrect)
      expect(tracked).toBe(clips.length)
      for (const r of results) {
        expect(r.wrongNoteWindows, r.name).toBe(0)
        expect(r.correctWindows, r.name).toBeGreaterThanOrEqual(3)
        expect(r.p50AbsCents, r.name).toBeLessThan(20)
        expect(r.firstCorrectMs, r.name).toBeLessThan(600)
      }
    },
  )
})
