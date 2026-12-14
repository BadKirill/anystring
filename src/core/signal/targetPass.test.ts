import { describe, expect, it } from 'vitest'

import { initialTargetPass, stepTargetPass, type TargetPassState } from './targetPass'

function fall(previous: number, cents: number, stringIndex = 0) {
  const state: TargetPassState = {
    tuningKey: 'a',
    stringIndex,
    previousCents: previous,
  }
  return stepTargetPass(state, { tuningKey: 'a', stringIndex, cents })
}

describe('stepTargetPass', () => {
  it('EC-pass-cross marks a slight sharp reading that falls through to flat', () => {
    const step = fall(12, -12)
    expect(step.passed).toBe(true)
    expect(step.state).toEqual({ tuningKey: 'a', stringIndex: 0, previousCents: -12 })
  })

  it('EC-pass-on marks a reading that was already in the window and then went flat', () => {
    expect(fall(-3, -12).passed).toBe(true)
  })

  it('EC-pass-sharp ignores a start that was more than slightly sharp', () => {
    expect(fall(21, -12).passed).toBe(false)
  })

  it('EC-pass-flat ignores a note that was already flat', () => {
    expect(fall(-20, -30).passed).toBe(false)
  })

  it('EC-pass-rise ignores a pitch that climbs', () => {
    expect(fall(-12, 12).passed).toBe(false)
  })

  it('EC-pass-hold ignores a pitch that stays sharp', () => {
    expect(fall(12, 10).passed).toBe(false)
  })

  it('EC-pass-edge counts the sharp limit and the first flat cent', () => {
    expect(fall(20, -8.01).passed).toBe(true)
    expect(fall(20.01, -12).passed).toBe(false)
    expect(fall(12, -8).passed).toBe(false)
  })

  it('EC-pass-overshoot ignores jumps ending more than 20 cents flat', () => {
    expect(fall(12, -20).passed).toBe(true)
    expect(fall(12, -20.01).passed).toBe(false)
    expect(fall(12, -100).passed).toBe(false)
  })

  it('EC-pass-string does not pair a sharp reading with the next string', () => {
    const state: TargetPassState = {
      tuningKey: 'a',
      stringIndex: 0,
      previousCents: 12,
    }
    const step = stepTargetPass(state, { tuningKey: 'a', stringIndex: 1, cents: -12 })
    expect(step.passed).toBe(false)
    expect(step.state).toEqual({ tuningKey: 'a', stringIndex: 1, previousCents: -12 })
  })

  it('EC-pass-tuning does not pair readings after the target note changes', () => {
    const state: TargetPassState = {
      tuningKey: 'e2',
      stringIndex: 0,
      previousCents: 0,
    }
    const step = stepTargetPass(state, { tuningKey: 'f2', stringIndex: 0, cents: -100 })
    expect(step.passed).toBe(false)
    expect(step.state.previousCents).toBe(-100)
  })

  it('EC-pass-gap forgets the previous reading when the signal drops', () => {
    const heard = fall(12, 12)
    const gap = stepTargetPass(heard.state, {
      tuningKey: 'a',
      stringIndex: null,
      cents: null,
    })
    expect(gap.passed).toBe(false)
    expect(gap.state).toEqual(initialTargetPass())
    const later = stepTargetPass(gap.state, {
      tuningKey: 'a',
      stringIndex: 0,
      cents: -12,
    })
    expect(later.passed).toBe(false)
  })
})
