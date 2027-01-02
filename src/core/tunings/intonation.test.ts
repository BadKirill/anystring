import { describe, expect, it } from 'vitest'
import { beginCheck, measureIntonation, verdict, type Intonation } from './intonation'
const shift = (hz: number, cents: number) => hz * 2 ** (cents / 1200)
function feed(s: Intonation, hz: number | null, count = 3, gap = 90): Intonation {
  for (let i = 0; i < count; i++) s = measureIntonation(s, 110, hz, s.lastAt + gap)
  return s
}
function trial(cents: number, previous: number[] = []) {
  const first = feed(beginCheck(previous), shift(110, 4))
  const harmonic = feed(feed(first, null, 1), shift(220, 6))
  return feed(feed(harmonic, null, 1), shift(220, cents + 6))
}
describe('intonation', () => {
  it('EC-intonation-relative compares the fretted note with the observed harmonic, not equal temperament', () => {
    for (const cents of [0, -14, 12, 7.9, -7.9, 8.1]) {
      const result = trial(cents)
      expect(result.stage).toBe('done')
      expect(result.results[0]).toBeCloseTo(cents, 6)
      expect(feed(result, 220)).toBe(result)
      expect(verdict(result.results)).toBe('repeat')
    }
  })
  it('EC-intonation-repeat requires two agreeing plucks on the same side for an adjustment', () => {
    expect(verdict([4, 6])).toBe('centered')
    expect(verdict([8, -8])).toBe('repeat')
    expect(verdict([9, 6])).toBe('repeat')
    expect(verdict([9, 18])).toBe('repeat')
    expect(verdict([14, 13])).toBe('sharp')
    expect(verdict([-10, -12])).toBe('flat')
    expect(verdict([8, 8])).toBe('centered')
    expect(trial(12, [98, 11]).results).toHaveLength(2)
  })
  it('EC-intonation-separation rejects an out-of-tune open note, wrong octave and ringing sustain', () => {
    const initial = beginCheck()
    expect(feed(initial, shift(110, 9)).advice).toBe('retune')
    expect(feed(initial, 220).advice).toBe('check-note')
    const open = feed(initial, 110)
    expect(open.stage).toBe('harmonic')
    expect(feed(open, 220, 25)).toBe(open)
    const ready = feed(open, null, 1)
    expect(feed(ready, 110).stage).toBe('harmonic')
    expect(feed(ready, shift(220, 32)).stage).toBe('harmonic')
    const fret = feed(ready, 220)
    expect(feed(fret, 220, 15)).toBe(fret)
    expect(feed(feed(fret, null, 1), 440).stage).toBe('fretted')
  })
  it('EC-intonation-hold resets on gaps, unstable readings, invalid data and dropouts', () => {
    const base = feed(beginCheck(), 110, 2)
    for (const hz of [NaN, Infinity, 0, null, -2])
      expect(feed(base, hz, 1).samples).toEqual([])
    expect(feed(base, 110, 1, 260).stage).toBe('open')
    expect(feed(base, shift(110, 7), 1).stage).toBe('open')
    expect(feed(base, 110, 1).stage).toBe('harmonic')
  })
})

it('keeps the release gate closed on invalid data and rejects invalid targets', () => {
  const fresh = beginCheck()
  expect(measureIntonation(fresh, NaN, 110, 50)).toEqual(fresh)
  const next = feed(fresh, 110)
  expect(feed(next, NaN, 1).waiting).toBe(true)
  expect(feed(fresh, shift(110, -8)).stage).toBe('harmonic')
  expect(verdict(trial(8, [8]).results)).toBe('centered')
})
