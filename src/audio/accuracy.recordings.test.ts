import { expect, it } from 'vitest'
import { centsBetween, midiToFrequency, midiToPitch } from '../core/music'
import { loadFixture, measure, transpose } from '../test/recording'
import { calibration, offsets, calibratedTone } from '../test/calibration'

it.each(calibration)(
  'EC-calibrated-tone checks fixed cent offsets on $instrument at both sample rates',
  ({ instrument, midi }) => {
    for (const rate of [44100, 48000]) {
      for (const offset of offsets) {
        const hz = midiToFrequency(midi) * 2 ** (offset / 1200)
        const signal = calibratedTone(hz, rate)
        const m = measure(signal, midiToPitch(midi), hz, 0, instrument, rate)
        const label = JSON.stringify({ instrument, rate, offset })
        expect(m.correctWindows, label).toBeGreaterThanOrEqual(3)
        expect(m.wrongNoteWindows, label).toBe(0)
        expect(Math.max(...m.absoluteCents), label).toBeLessThan(0.5)
        if (Math.abs(offset) < 8) expect(m.greenWindows, label).toBe(m.correctWindows)
        if (Math.abs(offset) > 8) expect(m.greenWindows, label).toBe(0)
      }
    }
  },
)

it.each(calibration)(
  'EC-cent-recording checks detuned $instrument recordings through the display',
  ({ instrument, midi, name, reference }) => {
    const raw = loadFixture(name + '.wav', 'recorded-strings')
    const base = midiToFrequency(midi)
    const readings = offsets.map((offset) => {
      const shift = offset - centsBetween(reference, base)
      const pcm = transpose(raw, shift)
      const expected = base * 2 ** (offset / 1200)
      const m = measure(pcm, midiToPitch(midi), expected, 0, instrument)
      expect(m.correctWindows).toBeGreaterThan(0)
      expect(m.wrongNoteWindows).toBe(0)
      expect(m.rawGreenWindows + m.heldGreenWindows + m.passOnlyWindows).toBe(
        m.greenWindows,
      )
      if (Math.abs(offset) >= 25) expect(m.greenWindows).toBe(0)
      return {
        offset,
        green: m.greenWindows,
        tracked: m.correctWindows,
        raw: m.rawGreenWindows,
        held: m.heldGreenWindows,
        passed: m.passOnlyWindows,
      }
    })
    console.log('[offsets]', JSON.stringify({ instrument, readings }))
  },
)
