import { describe, expect, it } from 'vitest'

import { midiToPitch } from './notes'
import { centsBetween } from './cents'
import {
  atStandardPitch,
  frequencyToMidiFloat,
  midiToFrequency,
  pitchToFrequency,
} from './frequency'

describe('midiToFrequency', () => {
  it('EC-a440 maps A4 (69) to 440 Hz', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 6)
  })

  it('maps standard guitar low E2 to ~82.41 Hz', () => {
    expect(midiToFrequency(40)).toBeCloseTo(82.407, 3)
  })
})

describe('pitchToFrequency', () => {
  it('maps the Demiurge bass strings to their frequencies', () => {
    expect(pitchToFrequency({ note: 'F', octave: 1 })).toBeCloseTo(43.654, 3)
    expect(pitchToFrequency({ note: 'G#', octave: 1 })).toBeCloseTo(51.913, 3)
    expect(pitchToFrequency({ note: 'A#', octave: 1 })).toBeCloseTo(58.27, 2)
    expect(pitchToFrequency({ note: 'D#', octave: 2 })).toBeCloseTo(77.782, 3)
  })
})

describe('frequencyToMidiFloat', () => {
  it('is the inverse of midiToFrequency', () => {
    for (let midi = 20; midi <= 100; midi += 1) {
      expect(frequencyToMidiFloat(midiToFrequency(midi))).toBeCloseTo(midi, 9)
    }
  })

  it('returns fractional values between notes', () => {
    expect(frequencyToMidiFloat(445)).toBeGreaterThan(69)
    expect(frequencyToMidiFloat(445)).toBeLessThan(69.5)
  })
})

describe('concert pitch', () => {
  it.each([400, 432, 440, 442, 443, 480])(
    'EC-concert-scale transposes every target and matches its inverse at A4=%i',
    (reference) => {
      for (let midi = 12; midi <= 95; midi++) {
        const expected = reference * 2 ** ((midi - 69) / 12)
        const preview = pitchToFrequency(midiToPitch(midi), reference)
        expect(preview).toBeCloseTo(expected, 9)
        expect(atStandardPitch(preview, reference)).toBeCloseTo(midiToFrequency(midi), 9)
      }
    },
  )

  it('maintains the cent offset at the tuning boundary without changing the default result', () => {
    for (const cents of [-8.01, -7.99, 7.99, 8.01]) {
      const factor = 2 ** (cents / 1200)
      expect(atStandardPitch(110 * factor, 440)).toBe(110 * factor)
      expect(centsBetween(atStandardPitch(108 * factor, 432), 110)).toBeCloseTo(cents, 9)
    }
  })
})
