import { expect, it } from 'vitest'
import { PRESET_TUNINGS } from './presets'
import { stringWarning } from './stringWarning'

const guitar = PRESET_TUNINGS[0]
if (!guitar) throw new Error('Missing guitar')
it('EC-wrong-string distinguishes a neighbouring open string from a detuned target', () => {
  expect(stringWarning(guitar, 4, -400)).toEqual({
    reason: 'other-string',
    semitones: -4,
  })
  expect(stringWarning(guitar, 0, 535)?.reason).toBe('other-string')
  for (const offset of [0, 8, -8, 42, -80, 536, NaN, Infinity])
    expect(stringWarning(guitar, 0, offset)).toBeNull()
  expect(stringWarning(guitar, 20, 500)).toBeNull()
})
it('EC-wrong-octave protects both directions including compound octaves and unisons', () => {
  for (const cents of [-1200, 1235, 2400, -2395])
    expect(stringWarning(guitar, 0, cents)?.reason).toBe('octave')
  const unison = {
    ...guitar,
    strings: guitar.strings.slice(0, 1).concat(guitar.strings.slice(0, 1)),
  }
  expect(stringWarning(unison, 0, 12)).toBeNull()
  expect(stringWarning(unison, 0, 1150)).toBeNull()
})
