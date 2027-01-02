import { describe, expect, it } from 'vitest'

import {
  startAttempt,
  readAttempt,
  endAttempt,
  type AttemptEvent,
  type AttemptIdentity,
  type AttemptTarget,
} from './attempt'
import { toSignal } from './events'

const identity: AttemptIdentity = {
  origin: 'auto',
  platform: 'android',
  version: '1.2.3',
  instrument: 'bass',
  mode: 'strings',
  selection: 'auto',
  calibration: 'standard',
  attemptId: 'id',
}
const target: AttemptTarget = {
  tuning: {
    id: 'private',
    name: 'secret',
    instrument: 'bass',
    strings: [{ pitch: { note: 'A', octave: 1 } }, { pitch: { note: 'A', octave: 2 } }],
  },
  manualStringIndex: null,
}
function run(context = identity) {
  const start = startAttempt(context, 100)
  let attempt = start.attempt
  const events: AttemptEvent[] = [...start.events]
  let now = 100
  const play = (
    frequency: number | null,
    count = 1,
    selected = target,
    signal = true,
    gap = 85,
  ) => {
    for (let i = 0; i < count; i++) {
      now += gap
      const result = readAttempt(attempt, { signal, frequency }, selected, now)
      events.push(...result.events)
      attempt = result.attempt
    }
  }
  return { play, events, end: () => endAttempt(attempt, 'stop', now) }
}

describe('tuning v2', () => {
  it('EC-attempt-funnel emits each stage once, with elapsed and active times and unique strings', () => {
    const a = run()
    a.play(null, 2, target, false)
    a.play(null)
    a.play(60)
    a.play(55, 6)
    expect(a.end()).toMatchObject({ outcome: 'stable' })
    a.play(110, 6)
    expect(a.events.map((e) => e.type)).toEqual([
      'tuning.v2.start',
      'tuning.v2.signal',
      'tuning.v2.pitch',
      'tuning.v2.stable',
      'tuning.v2.complete',
    ])
    expect(a.end()).toEqual({
      ...identity,
      type: 'tuning.v2.end',
      signalMs: 255,
      pitchMs: 340,
      stableMs: 595,
      durationMs: 1360,
      activeMs: 1105,
      reason: 'stop',
      outcome: 'complete',
    })
    expect(toSignal(a.end()).payload).toEqual({
      ...identity,
      signalMs: '255',
      pitchMs: '340',
      stableMs: '595',
      durationMs: '1360',
      activeMs: '1105',
      reason: 'stop',
      outcome: 'complete',
    })
  })

  it('EC-attempt-no-pitch keeps no signal, no pitch and out of tune distinct even on short attempts', () => {
    const a = run()
    expect(a.end()).toMatchObject({ durationMs: 0, outcome: 'no-signal' })
    expect(a.end()).not.toHaveProperty('activeMs')
    a.play(null)
    expect(a.end()).toMatchObject({ outcome: 'no-pitch', activeMs: 0 })
    a.play(55 * 2 ** (8.01 / 1200), 5)
    expect(a.end()).toMatchObject({ outcome: 'off-target' })
    a.play(55 * 2 ** (-7.99 / 1200), 3)
    expect(a.end()).toMatchObject({ outcome: 'stable' })
  })

  it('EC-attempt-hold rejects a brief pass, stale frames, dropout and switching targets', () => {
    const a = run()
    a.play(55, 2)
    a.play(55 * 2 ** (-12 / 1200))
    a.play(55, 2)
    a.play(null)
    a.play(55, 2)
    a.play(55, 1, target, true, 900)
    a.play(110, 2)
    expect(a.end()).toMatchObject({ outcome: 'transient' })
    expect(a.events).toHaveLength(3)
    a.play(110)
    expect(a.end()).toMatchObject({ outcome: 'stable' })
  })

  it('EC-attempt-unison requires a resolved string, including separate manual targets', () => {
    const a = run()
    const unison = {
      ...target,
      tuning: {
        ...target.tuning,
        strings: [
          ...target.tuning.strings.slice(0, 1),
          ...target.tuning.strings.slice(0, 1),
        ],
      },
    }
    a.play(55, 5, unison)
    expect(a.end()).toMatchObject({ outcome: 'ambiguous' })
    a.play(55, 3, { ...unison, manualStringIndex: 0 })
    expect(a.end()).toMatchObject({ outcome: 'stable' })
    a.play(55, 3, { ...unison, manualStringIndex: 1 })
    expect(a.end()).toMatchObject({ outcome: 'complete' })
  })

  it('uses the local calibrated boundary for manual, auto and chromatic holds', () => {
    for (const mode of ['strings', 'chromatic'] as const) {
      for (const manualStringIndex of [null, 1]) {
        const app = run({ ...identity, mode, calibration: 'higher' })
        const selected = { ...target, manualStringIndex, concertPitchHz: 443 }
        app.play((443 / 4) * 2 ** (-8.01 / 1200), 4, selected)
        expect(app.end()).toMatchObject({ outcome: 'off-target' })
        app.play((443 / 4) * 2 ** (7.99 / 1200), 3, selected)
        expect(app.end()).toMatchObject({ outcome: 'stable' })
      }
    }
  })

  it('EC-attempt-chromatic requires the same nearest note and has no completion milestone', () => {
    const a = run({ ...identity, mode: 'chromatic', selection: 'nearest' })
    a.play(440, 2)
    a.play(220, 2)
    expect(a.end()).toMatchObject({ outcome: 'transient' })
    a.play(220, 5)
    a.play(440, 5)
    expect(a.end()).toMatchObject({ outcome: 'stable' })
    expect(a.events.filter((e) => e.type === 'tuning.v2.complete')).toEqual([])
  })
})
