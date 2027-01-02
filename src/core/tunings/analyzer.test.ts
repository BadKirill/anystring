import { describe, expect, it } from 'vitest'

import { pitchToFrequency, type NoteName } from '../music'
import { analyze, analyzeChromatic, analyzeString, IN_TUNE_CENTS } from './analyzer'
import { PRESET_TUNINGS } from './presets'
import type { Tuning } from './types'

function tuningOf(specs: [NoteName, number][]): Tuning {
  return {
    id: 'test',
    name: 'Test',
    instrument: 'bass',
    strings: specs.map(([note, octave]) => ({ pitch: { note, octave } })),
  }
}

const DEMIURGE = tuningOf([
  ['F', 1],
  ['A#', 1],
  ['D#', 2],
  ['G#', 2],
])

describe('analyze', () => {
  it('reports in-tune when playing exactly the target frequency', () => {
    const f1 = pitchToFrequency({ note: 'F', octave: 1 })
    const result = analyze(f1, DEMIURGE)
    expect(result).toEqual({ stringIndex: 0, cents: 0, direction: 'in-tune' })
  })

  it('matches every Demiurge string to itself', () => {
    for (const [index, string] of DEMIURGE.strings.entries()) {
      const result = analyze(pitchToFrequency(string.pitch), DEMIURGE)
      expect(result?.stringIndex).toBe(index)
    }
  })

  it('says tighten when flat and loosen when sharp', () => {
    const target = pitchToFrequency({ note: 'A#', octave: 1 })
    expect(analyze(target * 0.98, DEMIURGE)?.direction).toBe('tighten')
    expect(analyze(target * 1.02, DEMIURGE)?.direction).toBe('loosen')
  })

  it('picks the nearer string for a frequency between two strings', () => {
    const low = pitchToFrequency({ note: 'F', octave: 1 })
    const high = pitchToFrequency({ note: 'A#', octave: 1 })
    const nearLow = low * 1.05
    const nearHigh = high * 0.95
    expect(analyze(nearLow, DEMIURGE)?.stringIndex).toBe(0)
    expect(analyze(nearHigh, DEMIURGE)?.stringIndex).toBe(1)
  })

  it('EC-intune-8 treats offsets within 8 cents as in tune and 9 cents as out', () => {
    const target = pitchToFrequency({ note: 'G#', octave: 2 })
    const sevenCentsSharp = target * 2 ** (7 / 1200)
    const nineCentsSharp = target * 2 ** (9 / 1200)
    expect(IN_TUNE_CENTS).toBe(8)
    expect(analyze(sevenCentsSharp, DEMIURGE)?.direction).toBe('in-tune')
    expect(analyze(nineCentsSharp, DEMIURGE)?.direction).toBe('loosen')
  })

  it('EC-empty-tuning returns null for a tuning with no strings', () => {
    expect(analyze(440, tuningOf([]))).toBeNull()
  })
})

describe('analyzeString', () => {
  it('analyzes only the requested string even when another is closer', () => {
    const f1 = pitchToFrequency({ note: 'F', octave: 1 })
    const result = analyzeString(f1, DEMIURGE, 1)
    expect(result?.stringIndex).toBe(1)
    expect(result?.direction).toBe('tighten')
  })

  it('EC-manual-oor returns null for an out-of-range string index', () => {
    expect(analyzeString(440, DEMIURGE, 9)).toBeNull()
  })

  it('EC-manual-far still reports direction when the played note is far from the selected string', () => {
    const highE = pitchToFrequency({ note: 'E', octave: 4 })
    const result = analyzeString(highE, DEMIURGE, 0)
    if (!result) {
      throw new Error('expected analysis')
    }
    expect(result.stringIndex).toBe(0)
    expect(Math.abs(result.cents)).toBeGreaterThan(50)
  })
})

describe('analyzeChromatic', () => {
  it('reports in-tune for exact A4', () => {
    expect(analyzeChromatic(440)).toEqual({
      pitch: { note: 'A', octave: 4 },
      cents: 0,
      direction: 'in-tune',
    })
  })

  it('says tighten when flat and loosen when sharp of nearest note', () => {
    const a4 = pitchToFrequency({ note: 'A', octave: 4 })
    expect(analyzeChromatic(a4 * 0.98).direction).toBe('tighten')
    expect(analyzeChromatic(a4 * 1.02).direction).toBe('loosen')
  })

  it('treats offsets within 8 cents as in tune and 9 cents as out', () => {
    const target = pitchToFrequency({ note: 'E', octave: 2 })
    const sevenCentsSharp = target * 2 ** (7 / 1200)
    const nineCentsSharp = target * 2 ** (9 / 1200)
    expect(analyzeChromatic(sevenCentsSharp).direction).toBe('in-tune')
    expect(analyzeChromatic(nineCentsSharp).direction).toBe('loosen')
  })

  it('EC-chromatic-boundary picks the nearer note between two semitones', () => {
    const f1 = pitchToFrequency({ note: 'F', octave: 1 })
    const fSharp1 = pitchToFrequency({ note: 'F#', octave: 1 })
    expect(analyzeChromatic(f1 * 1.02).pitch).toEqual({ note: 'F', octave: 1 })
    expect(analyzeChromatic(fSharp1 * 0.98).pitch).toEqual({ note: 'F#', octave: 1 })
  })
})

describe('PRESET_TUNINGS', () => {
  it('orders guitar and bass presets from lowest string to highest', () => {
    for (const tuning of PRESET_TUNINGS) {
      if (tuning.instrument === 'ukulele') {
        continue
      }
      const freqs = tuning.strings.map((s) => pitchToFrequency(s.pitch))
      const sorted = [...freqs].sort((a, b) => a - b)
      expect(freqs).toEqual(sorted)
    }
  })

  it('EC-unison-many returns all matching indices without guessing the played string', () => {
    const tuning = tuningOf([
      ['E', 2],
      ['E', 3],
      ['E', 2],
      ['E', 2],
    ])
    const low = pitchToFrequency({ note: 'E', octave: 2 })
    expect(analyze(low * 0.98, tuning)).toMatchObject({
      stringIndex: null,
      candidates: [0, 2, 3],
      pitch: { note: 'E', octave: 2 },
      direction: 'tighten',
    })
    expect(analyze(low * 2, tuning)?.stringIndex).toBe(1)
    expect(analyzeString(low, tuning, 3)).toEqual({
      stringIndex: 3,
      cents: 0,
      direction: 'in-tune',
    })
  })

  it('EC-open-c-unison asks which Open C G4 string was played', () => {
    const openC = PRESET_TUNINGS.find((tuning) => tuning.id === 'ukulele-open-c')
    if (!openC) {
      throw new Error('ukulele-open-c preset is missing')
    }
    const g4 = pitchToFrequency({ note: 'G', octave: 4 })
    expect(analyze(g4, openC)).toEqual({
      stringIndex: null,
      candidates: [0, 3],
      pitch: { note: 'G', octave: 4 },
      cents: 0,
      direction: 'in-tune',
    })
  })

  it('EC-octave-apart tells guitar low E from high E', () => {
    const standard = PRESET_TUNINGS.find((tuning) => tuning.id === 'guitar-standard')
    if (!standard) {
      throw new Error('guitar-standard preset is missing')
    }
    expect(
      analyze(pitchToFrequency({ note: 'E', octave: 2 }), standard)?.stringIndex,
    ).toBe(0)
    expect(
      analyze(pitchToFrequency({ note: 'E', octave: 4 }), standard)?.stringIndex,
    ).toBe(5)
  })

  it('EC-d-modal-octaves keeps violin D3, D4, and D5 on different strings', () => {
    const dModal = PRESET_TUNINGS.find((tuning) => tuning.id === 'violin-d-modal')
    if (!dModal) {
      throw new Error('violin-d-modal preset is missing')
    }
    expect(analyze(pitchToFrequency({ note: 'D', octave: 3 }), dModal)?.stringIndex).toBe(
      0,
    )
    expect(analyze(pitchToFrequency({ note: 'D', octave: 4 }), dModal)?.stringIndex).toBe(
      1,
    )
    expect(analyze(pitchToFrequency({ note: 'D', octave: 5 }), dModal)?.stringIndex).toBe(
      3,
    )
  })

  it('EC-high-g matches reentrant High G to the G string, not A', () => {
    const highG = PRESET_TUNINGS.find((tuning) => tuning.id === 'ukulele-standard')
    if (!highG) {
      throw new Error('ukulele-standard preset is missing')
    }
    const g4 = pitchToFrequency({ note: 'G', octave: 4 })
    expect(analyze(g4, highG)?.stringIndex).toBe(0)
  })
})

it.each([-1, 1])(
  'EC-cent-edge includes exactly eight cents with sign %i only through the boundary',
  (sign) => {
    for (const tuning of PRESET_TUNINGS) {
      for (const [index, string] of tuning.strings.entries()) {
        const hz = pitchToFrequency(string.pitch)
        for (const offset of [7.999999, 8, 8.000001]) {
          const actual = hz * 2 ** ((sign * offset) / 1200)
          const outside = sign < 0 ? 'tighten' : 'loosen'
          const expected = offset <= 8 ? 'in-tune' : outside
          expect(analyzeString(actual, tuning, index)?.direction).toBe(expected)
          expect(analyze(actual, tuning)?.direction).toBe(expected)
          expect(analyzeChromatic(actual).direction).toBe(expected)
        }
      }
    }
  },
)

it('EC-auto-custom uses pitch distance with reversed order, close intervals and unisons', () => {
  const tuning = tuningOf([
    ['F', 2],
    ['E', 2],
  ])
  const at = (cents: number) =>
    pitchToFrequency({ note: 'E', octave: 2 }) * 2 ** (cents / 1200)
  expect(analyze(at(51), tuning, 1)?.stringIndex).toBe(1)
  expect(analyze(at(49), tuning, 0)?.stringIndex).toBe(0)
  expect(analyze(at(63), tuning, 1)?.stringIndex).toBe(0)
  expect(analyze(at(49), tuning, 42)?.stringIndex).toBe(1)
  const unison = tuningOf([
    ['F', 2],
    ['E', 2],
    ['F', 2],
  ])
  expect(analyze(at(51), unison, 1)).toMatchObject({
    stringIndex: null,
    candidates: [0, 2],
  })
})
