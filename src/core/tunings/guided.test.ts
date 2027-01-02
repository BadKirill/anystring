import { describe, expect, it } from 'vitest'

import { pitchToFrequency, type Pitch } from '../music'
import { startGuide, stepGuide } from './guided'
import { PRESET_TUNINGS } from './presets'
import type { Tuning } from './types'

const E2: Pitch = { note: 'E', octave: 2 }
const A2: Pitch = { note: 'A', octave: 2 }
const e = pitchToFrequency(E2)
const a = pitchToFrequency(A2)
const pair: Tuning = {
  name: 'Two strings',
  instrument: 'guitar',
  id: 'two',
  strings: [{ pitch: E2 }, { pitch: A2 }],
}

function play(tuning = pair) {
  let step = startGuide(10)
  return (frequency: number | null, readingId = step.lastId + 1) => {
    step = stepGuide(step, tuning, { frequency, readingId })
    return step
  }
}

describe('guided tuning', () => {
  it('EC-guide-fresh needs consecutive fresh readings within the regular cents limit', () => {
    const next = play()
    const first = startGuide(10)
    expect(stepGuide(first, pair, { frequency: e })).toBe(first)
    expect(next(e, 10).cue).toBe('play')
    expect(next(e, 11).cue).toBe('hold')
    expect(next(e, 11).index).toBe(0)
    expect(next(e, 13).index).toBe(0)
    expect(next(e * 2 ** (8.1 / 1200)).reading?.direction).toBe('loosen')
    expect(next(e * 2 ** (-8.1 / 1200)).reading?.direction).toBe('tighten')
    expect(next(e).index).toBe(0)
    expect(next(null).reading).toBeNull()
    expect(next(e * 2 ** (-7.9 / 1200)).cue).toBe('hold')
    expect(next(e * 2 ** (7.9 / 1200))).toMatchObject({
      index: 1,
      checked: [0],
      reading: null,
    })
    expect(next(e).reading).toBeNull()
  })

  it('EC-guide-verify starts over and waits on each miss in the second pass', () => {
    const next = play()
    next(e)
    next(e)
    next(a)
    expect(next(a)).toMatchObject({ phase: 'verify', index: 0, checked: [] })
    expect(next(a).cue).toBe('change')
    expect(next(80)).toMatchObject({
      cue: 'retune',
      index: 0,
      reading: { direction: 'tighten' },
    })
    expect(next(e).phase).toBe('verify')
    expect(next(e).checked).toEqual([0])
    expect(next(a).phase).toBe('verify')
    expect(next(113)).toMatchObject({ cue: 'retune', index: 1, checked: [0] })
    next(a)
    const done = next(a)
    expect(done).toMatchObject({ phase: 'complete', checked: [0, 1] })
    expect(next(null)).toBe(done)
  })

  it('EC-guide-unison requires a blank between matching strings and across passes', () => {
    const next = play({ ...pair, strings: [{ pitch: E2 }, { pitch: E2 }] })
    next(e)
    expect(next(e).cue).toBe('mute')
    expect(next(a).cue).toBe('mute')
    expect(next(e).cue).toBe('mute')
    expect(next(null).cue).toBe('play')
    next(e)
    expect(next(e)).toMatchObject({ phase: 'verify', index: 0, cue: 'mute' })
    expect(next(e).reading).toBeNull()
    next(null)
    expect(next(e).cue).toBe('hold')
  })

  it('guides every preset in its own string order, including reentrant tunings', () => {
    for (const tuning of PRESET_TUNINGS) {
      const next = play(tuning)
      for (const phase of ['tune', 'verify']) {
        for (const [index, string] of tuning.strings.entries()) {
          const hz = pitchToFrequency(string.pitch)
          next(null)
          expect(next(hz)).toMatchObject({ phase, index, cue: 'hold' })
          next(hz)
        }
      }
      expect(next(null).phase).toBe('complete')
    }
  })
})
