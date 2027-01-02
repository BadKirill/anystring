import { it, expect } from 'vitest'
import { formatPitch, pitchToMidi, MAX_OCTAVE } from '../music'
import { PRESET_TUNINGS } from './presets'
import { capoLimit, withCapo } from './capo'
import type { Tuning } from './types'
const source = PRESET_TUNINGS[0]
if (!source) throw new Error('No guitar')
it('EC-capo-range shifts every course including reentrant and custom pitches without mutating presets', () => {
  for (const tuning of PRESET_TUNINGS) {
    const enabled = ['guitar', 'ukulele'].includes(tuning.instrument)
    expect(capoLimit(tuning)).toBe(enabled ? 12 : 0)
    for (let fret = 1; fret <= 12; fret++) {
      const shifted = withCapo(tuning, fret)
      expect(shifted.strings.map((s) => pitchToMidi(s.pitch))).toEqual(
        tuning.strings.map((s) => pitchToMidi(s.pitch) + (enabled ? fret : 0)),
      )
    }
  }
  const custom = { ...source, id: 'custom:x', strings: source.strings.slice().reverse() }
  expect(withCapo(custom, 2).strings.map((s) => formatPitch(s.pitch))).toEqual([
    'F#4',
    'C#4',
    'A3',
    'E3',
    'B2',
    'F#2',
  ])
  expect(withCapo(custom, 0)).toBe(custom)
})
it('EC-capo-invalid rejects fractional, invalid and out-of-range positions instead of clipping an individual target', () => {
  const high: Tuning = {
    ...source,
    strings: [{ pitch: { note: 'A', octave: MAX_OCTAVE } }],
  }
  expect(capoLimit(high)).toBe(2)
  for (const f of [3, -1, 1.5, Infinity, NaN]) expect(withCapo(high, f)).toBe(high)
  expect(capoLimit({ ...source, strings: [] })).toBe(0)
})
